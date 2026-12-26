import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { ALERTS_OPEN_STORAGE_KEY } from '../client/features/live-guard/alertFold.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import type { AlertEvent } from '../shared/schemas/alert-event.ts'
import { localDay } from '../shared/time.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { guardLine, guardNow } from './guard-now.ts'
import { postCard } from './journal-api.ts'

/**
 * **The cards start at one height on every day, in each state of the alerts' fold** (FIELD-3 item 2, owner 2026-10-19,
 * D-638) — the region between the calendar and the first card: the guard's lines, the sizing fold, «هشدار قیمت», the
 * line of counts and the alerts' area. Measured where it lands in the browser, across the three days he named: one with
 * no alert, one with thirty, and today with three at level 3 — today also with every line the guard can say, the past
 * days with none. Folded and open, at both widths.
 *
 * The alerts are stubbed per day, as `live-guard.spec.ts` stubs them (no test run has a guard, D-241); each day holds the
 * same one #note, so nothing else between the calendar and the card differs.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

const dayBefore = (days: number): string => {
  const now = new Date()
  return localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 12))
}

const alertOf = (accountId: string, day: string, number: number, overrides: Partial<AlertEvent> = {}): AlertEvent => ({
  id: `5b7f0c1e-9a3d-4f61-8e2a-${String(number).padStart(12, '0')}`, account_id: accountId, rule: 'R3', level: 2, subject: `POSITION:38678${String(number)}`, step: 0,
  broker_day: day, broker_time: `${day}T11:46:38`, day, occurred_at: `${day}T12:${String(number % 60).padStart(2, '0')}:38+03:30`,
  // Each its own figure, so no two in a row are the same thing said twice (`collapse.ts`): thirty rows, not one run.
  measured: { symbol: 'XAUUSD', volume_lots_hundredths: 5, seconds_without_stop: 60 * number }, ...overrides,
})

const levelThree = (accountId: string, day: string, number: number): AlertEvent =>
  alertOf(accountId, day, number, { rule: 'R2', level: 3, measured: { symbol: 'XAUUSD', volume_lots_hundredths: 10 * number } })

/**
 * Today, everything the guard can say: watching, a budget and its lock, no phone, a stale calendar, and both prop limits
 * (PROP-1, D-650) — 120.60 open and 40.20 floating of 10,050.00, against 2% each: «1.2 % از 2 %» and «−0.4 % از 2 %».
 */
const watching = (accountId: string, day: string): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day,  trades: null,
  unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], sizing: null, day_pnl_minor: -10_050, balance_at_day_start_minor: 1_005_000,
  prop: {
    basis: 'balance_sod', basis_minor: 1_005_000, floating_minor: -4_020,
    open_risk: { limit_bp: 200, limit_minor: 20_100, used: { state: 'known', open_risk_minor: 12_060 } },
    floating: { limit_bp: 200, limit_minor: 20_100, loss_minor: 4_020 },
  },
  reader: 'never', recorded_at: null, moves_at: null, calendar: 'stale', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  budget: {
    budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 49_600, used_minor: 49_600 },
    lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: -49_600 } },
  },
})

async function answerAlerts(page: Page, byDay: Record<string, AlertEvent[]>, guard: GuardStatus): Promise<void> {
  await page.route('**/api/live/accounts/*/alerts*', async (route: Route) => {
    const day = new URL(route.request().url()).searchParams.get('day') ?? ''
    await route.fulfill({ json: { alerts: byDay[day] ?? [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard } })
  })
}

const firstCardTop = async (page: Page): Promise<number> => {
  const box = await page.locator('[data-card-id]').first().boundingBox()
  expect(box, 'the day’s card is laid out').not.toBeNull()
  return box?.y ?? NaN
}

type Fold = 'folded' | 'open'

interface Region {
  readonly page: Page
  readonly fold: Fold
  readonly strip: Locator
  readonly accountId: string
  readonly today: string
  readonly thirty: string
  readonly none: string
}

/** The account, its three days with one #note each, and what the alerts' read answers for each of them. */
async function aRegion(page: Page, width: number, fold: Fold, name: string): Promise<Region> {
  await page.setViewportSize({ width, height: 900 })
  if (fold === 'open') await page.addInitScript((key) => { window.localStorage.setItem(key, 'open') }, ALERTS_OPEN_STORAGE_KEY)
  const [today, thirty, none] = [dayBefore(0), dayBefore(1), dayBefore(2)]
  const accountId = await accountByApi(page, `Region ${String(width)} ${fold} ${name}`, NO_RULES)
  for (const day of [today, thirty, none]) await postCard(page, { account_id: accountId, kind: 'NOTE', day, body: 'یک یادداشت' })
  await answerAlerts(page, {
    [today]: [alertOf(accountId, today, 1, { rule: 'R1', level: 1, subject: '', measured: { day_pnl_minor: -10_050, limit_minor: 20_100 } }), ...[2, 3, 4].map((n) => levelThree(accountId, today, n))],
    [thirty]: Array.from({ length: 30 }, (_, index) => alertOf(accountId, thirty, index + 1)),
  }, watching(accountId, today))
  return { page, fold, strip: page.locator('[data-alert-strip]'), accountId, today, thirty, none }
}

/** The reference: today, three at level 3. Its strip's rows are checked, and its first card's top is the result. */
async function todayTop({ page, fold, strip, accountId, today }: Region): Promise<number> {
  await openDayOf(page, accountId, today)
  // GUARD-BOX-1 (D-1141; D-638 amended from four reserved rows to two): «وضعیت روز» keeps the guard's faint line and
  // «پایان روز»'s; the budget's, the notices' and the guard's own lines are the guard's now, behind the faint line's
  // press at these widths — folded, so it costs the region no height.
  await expect(strip.locator('[data-strip-row]')).toHaveCount(2)
  await expect(strip.locator('[data-strip-row]').nth(0)).toHaveAttribute('data-strip-row', 'guard')
  await expect(strip.locator('[data-strip-row]').nth(1)).toHaveAttribute('data-strip-row', 'day-end')
  await expect(guardLine(page)).toHaveText('Risk left 75 % Watching 12:30')
  await expect(strip.locator('[data-guard-now]')).toHaveCount(0)
  await expect(strip.locator('[data-alert-summary]')).toHaveText('4 alerts · Level 3: 3 · Level 1: 1')
  if (fold === 'folded') {
    // Three runs of level 3 in two lines: the latest, and «+2 more» that opens the fold.
    await expect(strip.locator('[data-alert-area="pinned"] [data-alert]')).toHaveCount(1)
    await expect(strip.locator('[data-alert-more]')).toHaveText('+2 more')
  } else {
    await expect(strip.locator('[data-alert]')).toHaveCount(4)
  }
  return firstCardTop(page)
}

const sameHeight = (label: string, y: number, first: number): void => {
  expect(Math.abs(y - first), `${label}: the card at ${String(y)}, not ${String(first)}`).toBeLessThanOrEqual(0.5)
}

/*
 * One other day a test, each against today in the same page (FLAKY-3's way): the three days in one test were four loads of the
 * page, and «at 390 px, folded» ran past its 30-s limit under four shards (GATE 4a's second gate, 2026-12-26).
 */
for (const width of [390, 1280]) {
  for (const fold of ['folded', 'open'] as const) {
    test(`at ${String(width)} px, ${fold}: the first card starts at one height on a day of thirty and today’s three at level 3`, async ({ page }) => {
      const region = await aRegion(page, width, fold, 'thirty')
      const { strip, accountId, thirty } = region
      const first = await todayTop(region)

      await openDayOf(page, accountId, thirty)
      await expect(strip.locator('[data-alert-summary]')).toHaveText('30 alerts · Level 2: 30')
      await expect(strip.locator('[data-guard]')).toHaveCount(0)
      await expect(strip.locator('[data-prop]')).toHaveCount(0)
      // A past day: both rows keep their place, the faint line's blank.
      await expect(strip.locator('[data-strip-row]')).toHaveCount(2)
      await expect(strip.locator('[data-strip-row="guard"]')).toBeEmpty()
      await expect(strip.locator('[data-alert]')).toHaveCount(fold === 'open' ? 30 : 0)
      sameHeight('thirty alerts', await firstCardTop(page), first)
    })

    test(`at ${String(width)} px, ${fold}: the first card starts at one height on a day of none and today’s three at level 3, whose guard’s now says everything`, async ({ page }) => {
      const region = await aRegion(page, width, fold, 'none')
      const { strip, accountId, none } = region
      const first = await todayTop(region)

      // Pressed, the guard's now opens under the line with everything the guard can say here (the cards move by his
      // press, as the alerts' fold moves them) — the prop line among the small lines, its floating figure not emphasised.
      const now = await guardNow(page)
      await expect(now.locator('[data-guard="watching"]')).toBeVisible()
      await expect(now.locator('[data-budget]')).toHaveText('Risk left 1,504.00 of 2,000.00 USD')
      await expect(now.locator('[data-phone="never"]')).toBeVisible()
      await expect(now.locator('[data-guard-small="prop"][data-prop]')).toHaveText('Open risk 1.2% of 2% · floating −0.4% of 2%')
      await expect(now.locator('[data-prop]')).toHaveAttribute('title', 'Floating = equity − balance: open swap is in it, the commission of closing is not.')
      await expect(now.locator('[data-prop] [data-measure]')).toHaveCount(0)

      await openDayOf(page, accountId, none)
      await expect(strip.locator('[data-alert-summary]')).toHaveText('0 alerts')
      if (fold === 'open') await expect(strip.locator('[data-alert-none]')).toHaveText('No alerts.')
      sameHeight('no alerts', await firstCardTop(page), first)
    })
  }
}

test('«+N» opens the fold, and the guard’s faint line stays one line at 390 px, its press saying what it opens', { tag: '@folded' }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  const today = dayBefore(0)
  const accountId = await accountByApi(page, 'Region more', NO_RULES)
  await answerAlerts(page, { [today]: [2, 3, 4].map((n) => levelThree(accountId, today, n)) }, watching(accountId, today))
  await openDayOf(page, accountId, today)

  // GUARD-BOX-1 (D-1141): the budget's row is gone; the one line left is the faint line, and it stays one line high at
  // 390 px — cut with an ellipsis inside its press, never wrapped — whatever it holds.
  const row = page.locator('[data-strip-row="guard"]')
  await expect(guardLine(page)).toHaveText('Risk left 75 % Watching 12:30')
  const press = row.locator('button[aria-expanded]')
  const [rowBox, pressBox] = [await row.boundingBox(), await press.boundingBox()]
  // The row is clipped to one line (`1lh`); the press inside it would still measure two had it wrapped.
  expect(pressBox?.height ?? NaN, 'the faint line’s press is one line high at 390 px').toBeLessThanOrEqual((rowBox?.height ?? NaN) + 0.5)
  await expect(press).toHaveAttribute('aria-label', 'The live guard now — press for all of it')

  await page.locator('[data-alert-more]').click()
  await expect(page.locator('[data-alert-fold]')).toHaveAttribute('data-alert-fold', 'open')
  await expect(page.locator('[data-alert-strip] [data-alert]')).toHaveCount(3)
})
