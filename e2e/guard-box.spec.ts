import { expect, test, type Locator, type Page, type Request, type Route } from '@playwright/test'

import { GUARD_BOX_OPEN_KEY } from '../client/features/live-guard/guardFolds.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import { nowIsoWithOffset } from '../shared/time.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { guardLine, guardNow } from './guard-now.ts'
import { tokenColour } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The guard's now: a box under «سشن‌ها», and «وضعیت روز»'s one faint line** (GUARD-BOX-1 §2.2–§2.3, his rulings of
 * 2026-11-23; D-1141).
 *
 * **What is stubbed and what is real** — `live-guard.spec.ts`'s arrangement: a test run starts no guard (D-386), so the
 * guard's status is answered in the browser with the figures a guard would have written; that the engine computes them
 * is `shared/live-guard/*.test.ts`'s, and that the view model reads them right is `guardNow.test.ts`'s. This is the
 * screen: where the box stands, what it says at each width, and that the faint line's press is the same now.
 *
 * The account's day: a budget of 2,000.00 with 496.00 used — 75 % of it left, calm; trade 2 of 3 — near; the daily
 * drawdown 1.2 % of 5 % — calm; the total 10.0 % of 12 % — at the edge.
 *
 * **«آخرین خواندن از متاتریدر»** (C5, D-1143) stands on the day's other side, in the start column: its time is the stubbed
 * status's `at` — 12:30:00 here, as the guard's sentence says; its state is the run's distance from 12:30, so the fresh,
 * stale and waking case answers an `at` of the moment of each request, or 25 s before it.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const WIDE = { width: 1440, height: 900 }

const watching = (accountId: string, day: string): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day, trades: { n: 2, max: 3 },
  unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], sizing: null, prop: null, day_pnl_minor: -12_000, balance_at_day_start_minor: 1_000_000,
  budget: { budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 49_600, used_minor: 49_600 }, lock: null },
  prop_drawdown: {
    daily: {
      limit_bp: 500, setting: 'equity_sod', freeze: null, basis: { state: 'known', basis_minor: 1_000_000, from: 'balance' },
      ceiling: { limit_bp: 500, base_minor: 1_000_000, limit_minor: 50_000, used_minor: 12_000, room_minor: 38_000 },
    },
    total: { mode: 'static', limit_bp: 1_200, base_minor: 1_000_000, limit_minor: 120_000, used_minor: 100_000, room_minor: 20_000 },
  },
  reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
})

type Watching = Extract<GuardStatus, { state: 'watching' }>

/**
 * `at`: the guard's read as each request is answered — fixed at 12:30 unless the case says otherwise; `more`: what else its
 * status says at that moment; `gate`: awaited before each answer, so a case can hold the journal's answer.
 */
async function guardedDay(page: Page, name: string, at?: () => string, { more, gate }: { more?: () => Partial<Watching>; gate?: () => Promise<void> } = {}): Promise<{ accountId: string; today: string; yesterday: string }> {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  await page.route('**/api/live/accounts/*/alerts*', async (route: Route) => {
    await gate?.()
    const answer = route.fulfill({
      json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: { ...watching(accountId, today), ...(at === undefined ? {} : { at: at() }), ...more?.() } },
    })
    // A held answer may be one the page has since given up on (a newer read took its place): nothing to answer then.
    await (gate === undefined ? answer : answer.catch(() => undefined))
  })
  return { accountId, today, yesterday }
}

const isAlertsRead = (request: Request): boolean => request.method() === 'GET' && /\/api\/live\/accounts\/[^/]+\/alerts/.test(request.url())

const box = (page: Page): Locator => page.locator('[data-side-column] [data-guard-box]')
const lastRead = (page: Page): Locator => page.locator('[data-start-column] [data-mt-read="box"]')
const MEASURES = ['Risk left 1,504.00 of 2,000.00 USD', 'Trades 2 of 3', 'Daily drawdown 1.2 % of 5 %', 'Total drawdown 10.0 % of 12 %']
const STATES = ['calm', 'near', 'calm', 'edge']

/** The column's boxes by their markers, top to bottom. */
const columnOrder = (page: Page): Promise<string[]> => page.locator('[data-side-column] > aside').evaluateAll((boxes) => boxes.map((one) =>
  ['data-mistakes-box', 'data-liked-tips', 'data-sessions-box', 'data-guard-box', 'data-wait-box', 'data-position-feed', 'data-signals-box'].find((name) => one.hasAttribute(name)) ?? '?'))

for (const size of [WIDE, { width: 1920, height: 1080 }]) {
  test(`at ${String(size.width)}: the box under «سشن‌ها», above the waiting list, beside the day — and the faint line plain`, async ({ page }) => {
    await page.setViewportSize(size)
    const { accountId, today } = await guardedDay(page, `Guard box ${String(size.width)}`)
    await openDayOf(page, accountId, today)

    await expect(box(page)).toHaveAttribute('data-guard-box', 'open')
    const order = await columnOrder(page)
    expect(order.indexOf('data-sessions-box') + 1, `the column: ${order.join(', ')}`).toBe(order.indexOf('data-guard-box'))
    expect(order.indexOf('data-guard-box') + 1, `the column: ${order.join(', ')}`).toBe(order.indexOf('data-wait-box'))
    const boxOf = (selector: string) => page.locator(selector).boundingBox()
    const [sessions, guard, wait] = [await boxOf('[data-side-column] [data-sessions-box]'), await boxOf('[data-side-column] [data-guard-box]'), await boxOf('[data-side-column] [data-wait-box]')]
    const [column, day] = [await boxOf('[data-side-column]'), await boxOf('[data-column]')]
    if (sessions === null || guard === null || wait === null || column === null || day === null) throw new Error('all are drawn')
    expect(guard.y).toBeGreaterThanOrEqual(sessions.y + sessions.height)
    expect(wait.y).toBeGreaterThanOrEqual(guard.y + guard.height)
    expect(guard.x).toBeGreaterThanOrEqual(column.x - 0.5)
    expect(guard.x + guard.width).toBeLessThanOrEqual(column.x + column.width + 0.5)
    const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
    // Beside the day, never over it: on its inline-end side.
    if (rtl) expect(guard.x + guard.width).toBeLessThanOrEqual(day.x)
    else expect(guard.x).toBeGreaterThanOrEqual(day.x + day.width)

    // The box's now: the guard's sentence, the four measures in their states, the floating figure nowhere among them.
    const now = box(page).locator('[data-guard-now]')
    await expect(now.locator('[data-guard="watching"]')).toHaveText('Live guard is watching MetaTrader — last checked 12:30.')
    await expect(now.locator('[data-measure]')).toHaveText(MEASURES)
    for (const [index, state] of STATES.entries()) await expect(now.locator('[data-measure]').nth(index)).toHaveAttribute('data-measure-state', state)
    // Three states, never green (D-031 / D-140 amended for this box only): calm the ordinary ink, near the warning rust
    // with its ⚠, the edge the danger ink with the filled alert.
    const figure = (index: number): Locator => now.locator('[data-measure]').nth(index).locator(':scope > span').nth(1)
    await expect(figure(0)).toHaveCSS('color', await tokenColour(page, '--text-primary'))
    await expect(figure(1)).toHaveCSS('color', await tokenColour(page, '--caution'))
    await expect(figure(3)).toHaveCSS('color', await tokenColour(page, '--danger'))
    await expect(figure(0).locator('[data-state-mark]')).toHaveCount(0)
    await expect(figure(1).locator('[data-state-mark="near"]')).toHaveAttribute('aria-label', 'near its limit')
    await expect(figure(3).locator('[data-state-mark="edge"]')).toHaveAttribute('aria-label', 'at its limit')

    // Beside the box, «وضعیت روز» keeps its faint line as plain text: no press, nothing to open in place.
    await expect(guardLine(page)).toHaveText('Risk left 75 % Trades 2 of 3 Watching 12:30')
    await expect(page.locator('[data-strip-row="guard"] button')).toHaveCount(0)
    await expect(page.locator('[data-guard-disclosure]')).toHaveCount(0)
    await expect(page.locator('[data-guard-now]')).toHaveCount(1)

    // C5 (D-1143): the last read from MetaTrader on the day's OTHER side — the start column, between the rail and the
    // day, disjoint from both; its line not repeated in the box's now while it is drawn.
    await expect(lastRead(page)).toBeVisible()
    await expect(lastRead(page).locator('[data-mt-read-time]')).toHaveText('12:30:00')
    await expect(page.locator('[data-mt-read="line"]')).toHaveCount(0)
    const [start, rail] = [await boxOf('[data-start-column] [data-mt-read="box"]'), await boxOf('[data-rail]')]
    if (start === null || rail === null) throw new Error('the start box and the rail are drawn')
    if (rtl) {
      expect(start.x).toBeGreaterThanOrEqual(day.x + day.width)
      expect(start.x + start.width).toBeLessThanOrEqual(rail.x)
    } else {
      expect(start.x + start.width).toBeLessThanOrEqual(day.x)
      expect(start.x).toBeGreaterThanOrEqual(rail.x + rail.width)
    }
  })
}

/*
 * Three cases where there was one, at its own semicolons (FLAKY-3's way): in one test they ran past the 30-s limit under four
 * shards' load (GATE 4a's first gate, 2026-12-26). Each has its own account, and every assertion is still made.
 */
const readTime = (page: Page): Locator => lastRead(page).locator('[data-mt-read-time]')
/** «وضعیت روز»'s faint line: its «Watching 12:30» wears the same state, from the same memory (the owner, decision 3; D-1145). */
const guardRow = (page: Page): Locator => page.locator('[data-strip-row="guard"]')
const faintRead = (page: Page): Locator => guardRow(page).locator('[data-faint-read]')

test('the last read: fresh in the ordinary ink', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await guardedDay(page, 'Last read', () => nowIsoWithOffset(new Date()))
  await openDayOf(page, accountId, today)

  const [time, faintTime] = [readTime(page), faintRead(page)]
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'fresh')
  await expect(time).toHaveCSS('color', await tokenColour(page, '--text-primary'))
  await expect(lastRead(page).locator('[data-mt-read-mark]')).toHaveCount(0)
  await expect(faintTime).toHaveAttribute('data-faint-read', 'fresh')
  await expect(faintTime.locator('bdi')).toHaveCSS('color', await tokenColour(page, '--text-faint'))
  await expect(faintTime.locator('[data-faint-read-mark]')).toHaveCount(0)
  await expect(lastRead(page).locator('[data-mt-read-age]')).toHaveText(/^\d{1,2} s ago$/)
  // An empty day: an empty read cannot be told to be his, so no change line at all (data-integrity-reviewer's MINOR 2) —
  // the day's read in hand first, so the count is not read before it.
  await expect(page.getByText('Nothing logged on this day yet. Start with a card.')).toBeVisible()
  await expect(lastRead(page).locator('[data-mt-read-change]')).toHaveCount(0)
  // GUARD-READ-1 (Q1 = A ruled; D-1148): «خواندن دوباره» — the box's one press on an empty day (was: none).
  await expect(lastRead(page).getByRole('button')).toHaveText(['Read again'])
  // A card of his on the day, and no fill, close or move: «No change today», with nothing to go to.
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'A note of his' })
  await page.reload()
  await expect(lastRead(page).locator('[data-mt-read-change="none"]')).toHaveText('No change today')
  await expect(lastRead(page).getByRole('button')).toHaveText(['Read again']) // «No change today» is not a press
})

test('the last read: after the page wakes, not fresh until the next read', async ({ page }) => {
  await page.setViewportSize(WIDE)
  let holding = false
  const held: (() => void)[] = []
  const gate = (): Promise<void> => (holding ? new Promise((resolve) => { held.push(resolve) }) : Promise.resolve())
  const { accountId, today } = await guardedDay(page, 'Last read woken', () => nowIsoWithOffset(new Date()), { gate })
  await openDayOf(page, accountId, today)
  const [time, faintTime] = [readTime(page), faintRead(page)]
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'fresh')
  await expect(faintTime).toHaveAttribute('data-faint-read', 'fresh')
  const oneRow = (await guardRow(page).boundingBox())?.height

  // Waking (a tab shown again, a laptop opened): the read in hand is not known current until the next one arrives — and
  // the journal is read again AT ONCE, not on the next 5-s beat (GUARD-READ-1, D-1148; BATCH 5's point 1, 7a). Its answer
  // is held here so the rust can be seen: a beat first, so the next is 5 s away and a read within 1.5 s is the wake's own.
  holding = true
  await page.waitForRequest(isAlertsRead)
  const reread = page.waitForRequest(isAlertsRead, { timeout: 1_500 })
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')) })
  await reread
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'stale')
  await expect(time).toHaveCSS('color', await tokenColour(page, '--caution'))
  await expect(faintTime).toHaveAttribute('data-faint-read', 'stale')
  await expect(faintTime.locator('bdi')).toHaveCSS('color', await tokenColour(page, '--caution'))
  expect((await guardRow(page).boundingBox())?.height).toBe(oneRow) // the mark in the row's one line: it never grows
  holding = false
  for (const answer of held.splice(0)) answer()
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'fresh', { timeout: 10_000 })
  await expect(faintTime).toHaveAttribute('data-faint-read', 'fresh')
  await expect(faintTime.locator('[data-faint-read-mark]')).toHaveCount(0)
})

test('the last read: past 20 s in the warning rust with ⚠', async ({ page }) => {
  await page.setViewportSize(WIDE)
  let behindMs = 0
  const { accountId, today } = await guardedDay(page, 'Last read behind', () => nowIsoWithOffset(new Date(Date.now() - behindMs)))
  await openDayOf(page, accountId, today)
  const [time, faintTime] = [readTime(page), faintRead(page)]
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'fresh')
  await expect(faintTime).toHaveAttribute('data-faint-read', 'fresh')

  // The guard's read 25 s old at every answer: the warning rust, the time and the age, with its ⚠ named.
  behindMs = 25_000
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'stale', { timeout: 10_000 })
  await expect(time).toHaveCSS('color', await tokenColour(page, '--caution'))
  await expect(lastRead(page).locator('[data-mt-read-age]')).toHaveCSS('color', await tokenColour(page, '--caution'))
  await expect(lastRead(page).locator('[data-mt-read-mark]')).toHaveAttribute('aria-label', 'not current')
  await expect(lastRead(page).locator('[data-mt-read-age]')).toHaveText(/^2\d s ago$/)
  await expect(faintTime).toHaveAttribute('data-faint-read', 'stale')
  await expect(faintTime.locator('bdi')).toHaveCSS('color', await tokenColour(page, '--caution'))
  await expect(faintTime.locator('[data-faint-read-mark]')).toHaveAttribute('aria-label', 'not current')
  await expect(guardLine(page)).toHaveText(/^Risk left 75 % Trades 2 of 3 Watching \d\d:\d\d$/) // its words unchanged
})

test('«Read again»: one press, one ask — «Reading…» until a later status says its count, then «Read» at the read’s own moment', async ({ page }) => {
  await page.setViewportSize(WIDE)
  let done = 0
  const { accountId, today } = await guardedDay(page, 'Read again', undefined, {
    more: () => ({ deals_asked: done, deals_at: `${todayAndYesterday().today}T12:30:07+03:30` }),
  })
  const asks: string[] = []
  let refused = false
  await page.route('**/api/live/accounts/*/read-now', (route: Route) => {
    asks.push(route.request().method())
    return route.fulfill(refused ? { status: 409, json: { refused: 'not-watching' } } : { status: 202, json: { asked: 1 } })
  })
  await openDayOf(page, accountId, today)
  const again = lastRead(page).locator('[data-mt-read-again]')
  const press = lastRead(page).getByRole('button', { name: 'Read again' })
  await expect(press).toHaveAttribute('title', 'Reads everything from MetaTrader again now — positions, orders and today’s deals')
  await expect(again).toHaveAttribute('data-mt-read-again', 'none')
  await expect(again.locator('[data-mt-read-said]')).toHaveCount(0)

  await press.click()
  await expect(again).toHaveAttribute('data-mt-read-again', 'reading')
  await expect(again.locator('[data-mt-read-said]')).toHaveText('Reading…')
  expect(asks).toEqual(['POST'])
  // The guard's next read answers count 1: the page's next read of the journal says it, at the read's own moment.
  done = 1
  await expect(again).toHaveAttribute('data-mt-read-again', 'read', { timeout: 10_000 })
  await expect(again.locator('[data-mt-read-said]')).toHaveText('Read 12:30:07')
  expect(asks, 'nothing asked on its own').toEqual(['POST'])

  // Refused — the guard not watching this account: «Not read yet» at once, in the warning ink; never a guessed cause.
  refused = true
  await press.click()
  await expect(again).toHaveAttribute('data-mt-read-again', 'notRead')
  await expect(again.locator('[data-mt-read-said]')).toHaveText('Not read yet')
  await expect(again.locator('[data-mt-read-said]')).toHaveCSS('color', await tokenColour(page, '--caution'))
  expect(asks).toEqual(['POST', 'POST'])
})

test('at 390 the faint line\'s mark of a read not current stays in its one line, seen (BATCH 5\'s point 3, measured)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { accountId, today } = await guardedDay(page, 'Guard line 390', () => nowIsoWithOffset(new Date(Date.now() - 25_000)))
  await openDayOf(page, accountId, today)
  const row = page.locator('[data-strip-row="guard"]')
  const mark = row.locator('[data-faint-read-mark]')
  await expect(mark).toHaveAttribute('aria-label', 'not current', { timeout: 10_000 })
  const [rowBox, markBox] = [await row.boundingBox(), await mark.boundingBox()]
  if (rowBox === null || markBox === null) throw new Error('the row and its mark are drawn')
  // Inside the row's one line on both axes: the row is one line high and clips — a mark past it would not be seen.
  expect(markBox.y).toBeGreaterThanOrEqual(rowBox.y - 0.5)
  expect(markBox.y + markBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height + 0.5)
  expect(markBox.x).toBeGreaterThanOrEqual(rowBox.x - 0.5)
  expect(markBox.x + markBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5)
})

test('folded, its rail says the risk left as a share of the budget, in its state — remembered by this browser', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await guardedDay(page, 'Guard box fold')
  await openDayOf(page, accountId, today)

  await box(page).getByRole('button', { name: 'Fold the live guard' }).click()
  await expect(box(page)).toHaveAttribute('data-guard-box', 'folded')
  await expect(box(page).locator('[data-guard-rail="calm"]')).toHaveText('75%')
  await expect(box(page).locator('[data-guard-rail] [data-state-mark]')).toHaveCount(0)
  // The rail's figure is isolated on the screen; in its label (an attribute) by the isolate's marks (D-155).
  await expect(box(page).locator('[data-guard-rail] bdi')).toHaveText(['75%'])
  await expect(box(page).locator('button[aria-expanded="false"]')).toHaveAttribute('aria-label', 'Live guard — ⁦75 %⁩ of today’s risk budget left. Press to open.')
  expect(await page.evaluate((key) => window.localStorage.getItem(key), GUARD_BOX_OPEN_KEY)).toBe('folded')

  await page.reload()
  await expect(box(page)).toHaveAttribute('data-guard-box', 'folded')
  await box(page).getByRole('button', { name: /^Live guard — / }).click()
  await expect(box(page)).toHaveAttribute('data-guard-box', 'open')
  await expect(box(page).locator('[data-measure]')).toHaveText(MEASURES)
})

test('at 1280 there is no box: the faint line is a press, and it opens the same now in place', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await guardedDay(page, 'Guard box narrow')
  await openDayOf(page, accountId, today)
  const inBox = await box(page).locator('[data-guard-now] > *').allTextContents()
  expect(inBox.length).toBeGreaterThan(4)

  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(page.locator('[data-side-column]')).toHaveCount(0)
  await expect(page.locator('[data-guard-box]')).toHaveCount(0)
  const press = page.locator('[data-strip-row="guard"] button[aria-expanded]')
  await expect(press).toHaveAttribute('aria-expanded', 'false')
  await expect(press).toHaveAttribute('aria-label', 'The live guard now — press for all of it')
  await expect(guardLine(page)).toHaveText('Risk left 75 % Trades 2 of 3 Watching 12:30')

  await expect(page.locator('[data-start-column]')).toHaveCount(0)
  const cardsBefore = await page.locator('[data-alert-strip]').boundingBox()
  const now = await guardNow(page)
  // The same now, line for line, with the same markers on the same text — and, with no start column here, the last read
  // from MetaTrader as its last line (§2.6, D-1143).
  const atNarrow = await now.locator(':scope > *').allTextContents()
  expect(atNarrow.slice(0, -1)).toEqual(inBox)
  await expect(now.locator(':scope > :last-child')).toHaveAttribute('data-mt-read', 'line')
  await expect(now.locator('[data-mt-read="line"] [data-mt-read-time]')).toHaveText('12:30:00')
  await expect(now.locator('[data-mt-read="line"]').getByRole('button')).toHaveText(['Read again']) // the disclosure can be reached (D-1148)
  await expect(now.locator('[data-measure]')).toHaveText(MEASURES)
  await expect(press).toHaveAttribute('aria-label', 'Fold')
  // His press moved what is under it down, as the alerts' fold does; pressed again, it folds.
  expect((await page.locator('[data-alert-strip]').boundingBox())?.height ?? 0).toBeGreaterThan(cardsBefore?.height ?? Infinity)
  await press.click()
  await expect(page.locator('[data-guard-disclosure]')).toHaveCount(0)
})

test('a past day has no box, and its faint line\'s row is blank — at 1280 too, on a day with no #trade', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, yesterday } = await guardedDay(page, 'Guard box past')
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-side-column] [data-sessions-box]')).toBeVisible()
  await expect(page.locator('[data-guard-box]')).toHaveCount(0)
  await expect(page.locator('[data-strip-row="guard"]')).toBeEmpty()
  // Changed by design, CLOCK-1 C3a (D-1168) and AMENDMENT A (D-1169): the start column is drawn on every day — on a past day
  // it holds the clock and the converter under it, and no last read.
  await expect(page.locator('[data-start-column] [data-day-clock]')).toBeVisible()
  await expect(page.locator('[data-start-column] > *')).toHaveCount(2)
  await expect(page.locator('[data-start-column] > :last-child')).toHaveAttribute('data-converter', /^(known|unknown)$/)
  await expect(page.locator('[data-mt-read]')).toHaveCount(0)
  // Changed by design, DAY-STATS-1 C3 (D-1159): a past day's row is its results' narrow line while the column is not drawn —
  // and a day with no #trade has none. Read once the line's own read has answered, so blank is its answer, not its wait.
  await expect(page.locator('[data-day-results-line="none"]')).toBeVisible()
  const read = page.waitForResponse((response) => /\/api\/stats\/accounts\/[^/]+\/days\/[^/]+$/.test(new URL(response.url()).pathname))
  await page.setViewportSize({ width: 1280, height: 900 })
  await read
  await expect(page.locator('[data-day-results]')).toHaveCount(0)
  await expect(page.locator('[data-strip-row="guard"]')).toBeEmpty()
})
