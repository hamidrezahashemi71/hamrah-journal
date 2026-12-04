import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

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

/** `at`: the guard's read as each request is answered — fixed at 12:30 unless the case says otherwise. */
async function guardedDay(page: Page, name: string, at?: () => string): Promise<{ accountId: string; today: string; yesterday: string }> {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({
    json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: { ...watching(accountId, today), ...(at === undefined ? {} : { at: at() }) } },
  }))
  return { accountId, today, yesterday }
}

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

test('the last read: fresh in the ordinary ink; past 20 s in the warning rust with ⚠; after the page wakes, not fresh until the next read', async ({ page }) => {
  await page.setViewportSize(WIDE)
  let behindMs = 0
  const { accountId, today } = await guardedDay(page, 'Last read', () => nowIsoWithOffset(new Date(Date.now() - behindMs)))
  await openDayOf(page, accountId, today)

  const time = lastRead(page).locator('[data-mt-read-time]')
  // «وضعیت روز»'s faint line: its «Watching 12:30» wears the same state, from the same memory (the owner, decision 3; D-1145).
  const row = page.locator('[data-strip-row="guard"]')
  const faintTime = row.locator('[data-faint-read]')
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'fresh')
  await expect(time).toHaveCSS('color', await tokenColour(page, '--text-primary'))
  await expect(lastRead(page).locator('[data-mt-read-mark]')).toHaveCount(0)
  await expect(faintTime).toHaveAttribute('data-faint-read', 'fresh')
  await expect(faintTime.locator('bdi')).toHaveCSS('color', await tokenColour(page, '--text-faint'))
  await expect(faintTime.locator('[data-faint-read-mark]')).toHaveCount(0)
  const oneRow = (await row.boundingBox())?.height
  await expect(lastRead(page).locator('[data-mt-read-age]')).toHaveText(/^\d{1,2} s ago$/)
  // An empty day: an empty read cannot be told to be his, so no change line at all (data-integrity-reviewer's MINOR 2) —
  // the day's read in hand first, so the count is not read before it.
  await expect(page.getByText('Nothing logged on this day yet. Start with a card.')).toBeVisible()
  await expect(lastRead(page).locator('[data-mt-read-change]')).toHaveCount(0)
  await expect(lastRead(page).getByRole('button')).toHaveCount(0) // no press to read again (Q1 = A)
  // A card of his on the day, and no fill, close or move: «No change today», with nothing to go to.
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'A note of his' })
  await page.reload()
  await expect(lastRead(page).locator('[data-mt-read-change="none"]')).toHaveText('No change today')
  await expect(lastRead(page).getByRole('button')).toHaveCount(0)

  // Waking (a tab shown again, a laptop opened): the read in hand is not known current until the next one arrives.
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')) })
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'stale')
  await expect(time).toHaveCSS('color', await tokenColour(page, '--caution'))
  await expect(faintTime).toHaveAttribute('data-faint-read', 'stale')
  await expect(faintTime.locator('bdi')).toHaveCSS('color', await tokenColour(page, '--caution'))
  expect((await row.boundingBox())?.height).toBe(oneRow) // the mark in the row's one line: it never grows
  await expect(lastRead(page)).toHaveAttribute('data-mt-read-state', 'fresh', { timeout: 10_000 })
  await expect(faintTime).toHaveAttribute('data-faint-read', 'fresh')
  await expect(faintTime.locator('[data-faint-read-mark]')).toHaveCount(0)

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
  await expect(now.locator('[data-measure]')).toHaveText(MEASURES)
  await expect(press).toHaveAttribute('aria-label', 'Fold')
  // His press moved what is under it down, as the alerts' fold does; pressed again, it folds.
  expect((await page.locator('[data-alert-strip]').boundingBox())?.height ?? 0).toBeGreaterThan(cardsBefore?.height ?? Infinity)
  await press.click()
  await expect(page.locator('[data-guard-disclosure]')).toHaveCount(0)
})

test('a past day has no box, and its faint line\'s row is blank', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, yesterday } = await guardedDay(page, 'Guard box past')
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-side-column] [data-sessions-box]')).toBeVisible()
  await expect(page.locator('[data-guard-box]')).toHaveCount(0)
  await expect(page.locator('[data-strip-row="guard"]')).toBeEmpty()
  await expect(page.locator('[data-start-column]')).toHaveCount(0)
  await expect(page.locator('[data-mt-read]')).toHaveCount(0)
})
