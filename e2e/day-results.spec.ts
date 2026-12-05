import { expect, test, type Locator, type Page, type Request, type Route } from '@playwright/test'

import { CARD_FILTER_STORAGE_KEY } from '../client/features/card-filter/storage.ts'
import { DAY_RESULTS_OPEN_KEY } from '../client/features/day-results/folds.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import type { DayResults } from '../shared/schemas/day-results.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { tokenColour } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«کارنامهٔ روز» — a day's own results in the position feed's slot** (DAY-STATS-1 C2, §4.3; D-1158).
 *
 * **What is stubbed and what is real** — `ux10b.spec.ts`'s arrangement: this journal cannot hold a closed trade, so the day's
 * results are answered in the browser with his own 2026-11-24 (C1's figures, recounted to the cent); that the route counts
 * them as «آمار» does is `day-results.integration.test.ts`'s pin, and that the box words them right is `view.test.ts`'s. The
 * guard's status is answered as `guard-box.spec.ts` answers it (a test run starts no guard, D-386). This is the screen:
 * where the box stands, its rail, its press, and when today's box appears — the cards, the rules and the day's end are real;
 * and, at a narrow width, its one faint line in «وضعیت روز»'s reserved row (C3, D-1159).
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const WIDE = { width: 1440, height: 900 }
const amount = (n: number, net: number, r: number) => ({ n, sum: { net_minor: net, r_hundredths: r * n, r_n: n }, per_trade: { net_minor: Math.trunc(net / n), r_hundredths: r, r_n: n } })
const resultsOf = (day: string, bestId: string): DayResults => ({
  day, currency: 'USD',
  trades: { n: 11, open_n: 0, ideas_n: 9 },
  closed: { n: 11, wins: amount(5, 30_000, 102), losses: amount(6, -22_315, -109), flat_n: 0, net: { net_minor: 7_685, r_hundredths: -142, r_n: 11 } },
  adherence: { yes: 5, partly: 3, no: 1, unanswered: 2 },
  best: { card_id: bestId, occurred_at: `${day}T18:10:12+03:30`, figure: { net_minor: 5_200, r_hundredths: 111, r_n: 1 }, direction: 'SHORT', symbol: 'XAUUSD' },
  balance: { start_minor: 992_273, end_minor: 999_958, pnl_minor: 7_685, pnl_bp: 77, moved_otherwise: false },
})
const LINES = [
  'Trades 11 Ideas 9', 'Won 5 Lost 6', 'Net +76.85 USD −1.42R', 'Average win +1.02R Average loss −1.09R',
  'Balance 9,922.73 → 9,999.58 USD +0.77%', 'Per plan 5 of 11 Partly 3 Unanswered 2', 'Best trade +1.11R Sell 18:10',
]

const isResultsRead = (request: Request): boolean => /\/api\/stats\/accounts\/[^/]+\/days\/[^/]+$/.test(new URL(request.url()).pathname)
const box = (page: Page): Locator => page.locator('[data-side-column] [data-day-results]')

/** Answers the day's results with his 2026-11-24 for whatever day is asked; `bestId` the card its best trade names. */
async function answerResults(page: Page, bestId = 'T-3QGYV'): Promise<void> {
  await page.route(/\/api\/stats\/accounts\/[^/]+\/days\/[^/]+$/, async (route: Route) => {
    const day = new URL(route.request().url()).pathname.split('/').pop() ?? ''
    await route.fulfill({ json: resultsOf(day, bestId) })
  })
}

/** The column's boxes by their markers, top to bottom. */
const columnOrder = (page: Page): Promise<string[]> => page.locator('[data-side-column] > aside').evaluateAll((boxes) => boxes.map((one) =>
  ['data-mistakes-box', 'data-liked-tips', 'data-sessions-box', 'data-guard-box', 'data-wait-box', 'data-position-feed', 'data-day-results', 'data-signals-box'].find((name) => one.hasAttribute(name)) ?? '?'))

test('a past day at 1440: the box in the feed\'s slot — after the waiting list, before the signals, beside the day — saying the day', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Results past', NO_RULES)
  await answerResults(page)
  await openDayOf(page, accountId, yesterday)

  await expect(box(page)).toHaveAttribute('data-day-results', 'open')
  await expect(box(page).locator('[data-day-results-line]')).toHaveText(LINES)
  await expect(page.locator('[data-position-feed]')).toHaveCount(0)
  const order = await columnOrder(page)
  expect(order.indexOf('data-wait-box') + 1, `the column: ${order.join(', ')}`).toBe(order.indexOf('data-day-results'))
  expect(order.indexOf('data-day-results') + 1, `the column: ${order.join(', ')}`).toBe(order.indexOf('data-signals-box'))

  const [results, column, day] = [await box(page).boundingBox(), await page.locator('[data-side-column]').boundingBox(), await page.locator('[data-column]').boundingBox()]
  if (results === null || column === null || day === null) throw new Error('the box, its column and the day are drawn')
  expect(results.x).toBeGreaterThanOrEqual(column.x - 0.5)
  expect(results.x + results.width).toBeLessThanOrEqual(column.x + column.width + 0.5)
  const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
  // Beside the day, never over it: on its inline-end side, mirrored by the page's direction.
  if (rtl) expect(results.x + results.width).toBeLessThanOrEqual(day.x)
  else expect(results.x).toBeGreaterThanOrEqual(day.x + day.width)
  // Every line inside the box: it wraps between pairs, never past the column's width.
  const overflow = await box(page).locator('[data-day-results-line]').evaluateAll((lines) => lines.filter((line) => line.scrollWidth > line.clientWidth + 0.5).length)
  expect(overflow).toBe(0)
  // The money and the R disagree in sign on this day: each in its own ink.
  await expect(box(page).locator('[data-day-results-line="net"] bdi[data-tone="loss"]')).toHaveCSS('color', await tokenColour(page, '--loss'))
  await expect(box(page).locator('[data-day-results-line="averages"] bdi[data-tone="profit"]')).toHaveCSS('color', await tokenColour(page, '--profit'))
  await expect(box(page).locator('[data-day-results-line="trades"] bdi').first()).toHaveCSS('color', await tokenColour(page, '--text-primary'))
})

test('folded, its rail says the day\'s net R in its ink with «R» under it — remembered by this browser', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Results fold', NO_RULES)
  await answerResults(page)
  await openDayOf(page, accountId, yesterday)

  await box(page).getByRole('button', { name: 'Fold the day’s results' }).click()
  await expect(box(page)).toHaveAttribute('data-day-results', 'folded')
  const rail = box(page).locator('[data-day-results-rail="loss"]')
  await expect(rail).toHaveText('−1.42R')
  await expect(rail.locator('bdi')).toHaveCSS('color', await tokenColour(page, '--loss'))
  // The figure on the screen is isolated; in the label (an attribute) by the isolate's marks (D-155).
  await expect(box(page).locator('button[aria-expanded="false"]')).toHaveAttribute('aria-label', 'The day’s results — net ⁦−1.42R⁩. Press to open.')
  expect(await page.evaluate((key) => window.localStorage.getItem(key), DAY_RESULTS_OPEN_KEY)).toBe('folded')

  await page.reload()
  await expect(box(page)).toHaveAttribute('data-day-results', 'folded')
  await box(page).getByRole('button', { name: /^The day’s results — / }).click()
  await expect(box(page).locator('[data-day-results-line]')).toHaveText(LINES)
})

test('the best trade\'s press goes to its card — unfolded, in view, flashed once — through the day\'s filter, which it clears', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Results best', NO_RULES)
  const trade = await postCard(page, { ...goldPlan(accountId, yesterday, 439_500, 100), kind: 'TRADE', body: 'the best of the day' })
  await answerResults(page, trade.id)
  // Only starred cards: the trade is hidden by the filter.
  await page.goto('/')
  await page.evaluate(([key, id]) => { window.localStorage.setItem(key, JSON.stringify({ [id]: { kinds: [], tags: [], untagged: false, starred: true } })) }, [CARD_FILTER_STORAGE_KEY, accountId] as const)
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator(`[data-card-id="${trade.id}"]`)).toHaveCount(0)

  const press = box(page).locator(`[data-day-results-best="${trade.id}"]`)
  await expect(press).toHaveAttribute('aria-label', 'Go to the Sell trade of 18:10')
  await press.click()
  const card = page.locator(`[data-card-id="${trade.id}"]`)
  await expect(card).toBeInViewport()
  await expect(card).toHaveAttribute('data-flash', '')
  await expect(card).not.toHaveAttribute('data-flash', '')
})

/** The guard watching this account today; `open` the positions MetaTrader holds — what today's box waits on. */
async function answerGuard(page: Page, accountId: string, day: string, said: { open: number }): Promise<void> {
  const guard = (): GuardStatus => ({
    state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day, trades: null,
    unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000,
    reader: 'never', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false }, open_positions: said.open,
  })
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: guard() } }))
}

test('today while live: the position feed, no box — and nothing read of the day\'s results', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Results today', NO_RULES)
  await answerGuard(page, accountId, today, { open: 0 })
  const reads: string[] = []
  page.on('request', (request) => { if (isResultsRead(request)) reads.push(request.url()) })
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-side-column] [data-position-feed]')).toBeVisible()
  await expect(page.locator('[data-day-results]')).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  expect(reads, 'a live day reads nothing of its results').toEqual([])
})

test('today, ended by his stop: the feed stays while a position is open, and the box takes its place once MetaTrader reads flat', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Results ended', NO_RULES)
  const said = { open: 1 }
  await answerGuard(page, accountId, today, said)
  await answerResults(page)
  await openDayOf(page, accountId, today)

  await page.locator('[data-day-end]').click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('[data-chips="day-end"] [data-chip="TWO_TRADES"]').click()
  await dialog.locator('[data-day-end-save]').click()
  await expect(page.locator('[data-day-ended="TWO_TRADES"]')).toBeVisible()
  // Ended is not flat: «پایان روز» sweeps orders, never positions.
  await expect(page.locator('[data-side-column] [data-position-feed]')).toBeVisible()
  await expect(page.locator('[data-day-results]')).toHaveCount(0)

  // MetaTrader reads flat at the guard's next read ("cannot tell" — no count — is never flat: `place.test.ts`).
  said.open = 0
  await expect(box(page)).toHaveAttribute('data-day-results', 'open')
  await expect(page.locator('[data-position-feed]')).toHaveCount(0)
  await expect(box(page).locator('[data-day-results-line]')).toHaveText(LINES)
})

test('at 1280 a past day\'s results are one faint line in «وضعیت روز»\'s reserved row; with the column drawn the row is blank', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Results narrow', NO_RULES)
  await answerResults(page)
  await openDayOf(page, accountId, yesterday)
  const row = page.locator('[data-strip-row="guard"]')
  // The column drawn: the box beside the day, the row blank.
  await expect(box(page).locator('[data-day-results-line]')).toHaveText(LINES)
  await expect(row).toBeEmpty()

  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(page.locator('[data-day-results]')).toHaveCount(0)
  await expect(row).toHaveText('Trades 11 Won 5 Lost 6 −1.42R')
  // Plain faint text: no press, no colour — the R's sign carries it.
  await expect(row.locator('button')).toHaveCount(0)
  const faint = await tokenColour(page, '--text-faint')
  await expect(row.locator('[data-day-results-narrow]')).toHaveCSS('color', faint)
  await expect(row.locator('bdi').last()).toHaveCSS('color', faint)
  // One line, never wrapped: the row is as high as its line.
  const [line, rowBox] = [await row.locator('[data-day-results-narrow]').boundingBox(), await row.boundingBox()]
  if (line === null || rowBox === null) throw new Error('the line and its row are drawn')
  expect(line.height).toBeLessThanOrEqual(rowBox.height + 0.5)
})
