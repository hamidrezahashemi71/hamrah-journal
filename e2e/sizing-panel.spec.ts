import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { SizingStatus } from '../shared/live-guard/sizing-status.ts'
import type { BudgetStatus, GuardStatus } from '../shared/live-guard/status.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **The sizing panel on today's page** (5L-B2; Addendum B §6) — what the next entry may risk, before he makes it.
 *
 * **What is stubbed and what is real**, as `live-guard.spec.ts` says of itself: a test run starts no guard and has no
 * connector, so the guard's status is answered in the browser with what a tick would have said — the addendum's own
 * account and its worked example, whose figures `shared/live-guard/budget.test.ts` and
 * `client/features/sizing/sizingAnswer.test.ts` prove. The instruments and the page are the real app's. What this
 * proves is the screen — and that the panel, used end to end, sends nothing.
 */
type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }] }] }
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

/** 100,000.00 at day start: budget 2,000.00, `used` of it gone, the lock waiting or begun. */
const budgetOf = (used_minor: number, lock: 'waiting' | 'active' = 'waiting'): BudgetStatus => ({
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: used_minor, used_minor },
  lock: { state: lock, trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 90_000 } },
})
const sizingOf = (more: Partial<SizingStatus> = {}): SizingStatus =>
  ({ per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {}, ...more })
/** The symbol's newest opening deal paid 7.00 for 1.00 lot: the lots reserve 0.14 a step for the two commissions (D-421). */
const PAID = { commissions: { XAUUSD: { paid_minor: 700, volume_lots_hundredths: 100 } } }
const FIRST_LEG = { allowed_risk_minor: 100_000, room_before_minor: 200_000 }

const watching = (accountId: string, day: string, budget: BudgetStatus | null, sizing: SizingStatus | null): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day,
  unavailable: [], unpriced: [], no_recorder: ['R16'], budget, sizing, day_pnl_minor: 0, balance_at_day_start_minor: 10_000_000, reader: 'never', recorded_at: null,
})

async function answerGuard(page: Page, guard: GuardStatus): Promise<void> {
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], guard } }))
}

/** The panel, opened, with gold picked. `type` fills one of its three price boxes. */
async function openPanel(page: Page) {
  const panel = page.locator('[data-sizing]')
  await panel.locator('summary').click()
  await panel.locator('[data-sizing-input="symbol"]').selectOption('XAUUSD')
  const type = (box: 'entry' | 'stop' | 'target', text: string) => panel.locator(`[data-sizing-input="${box}"]`).fill(text)
  return { panel, type }
}

test('sizes the addendum’s three legs with their commissions: 0.98 lot, then 0.61, then 0.48 — and sends nothing while it does', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Sizing legs', NO_RULES)
  await answerGuard(page, watching(accountId, today, budgetOf(0), sizingOf(PAID)))
  await openDayOf(page, accountId, today)
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(`${request.method()} ${request.url()}`)
  })

  const { panel, type } = await openPanel(page)
  await expect(panel.locator('summary')).toHaveText('Size of the next entry')
  await expect(panel.locator('[data-sizing-size="waiting"]')).toHaveText('Type the entry and the stop to size it.')
  await type('entry', '4150.00')
  await type('stop', '4140.00')
  await expect(panel.locator('[data-sizing-answer]')).toHaveText('Leg 1 · Allowed risk 1,000.00 USD · 0.98 lot — risks 980.00 USD · q 0.50')
  await expect(panel.locator('[data-sizing-cost]')).toHaveCount(0)

  // Leg 1 is at break-even and recorded: the next entry on this side is the pyramid's second leg.
  await page.unroute('**/api/live/accounts/*/alerts*')
  const second = sizingOf({ ...PAID, pyramids: [{ symbol: 'XAUUSD', direction: 'LONG', legs: 1, at_risk: 0, earlier: [FIRST_LEG] }] })
  await answerGuard(page, watching(accountId, today, budgetOf(0), second))
  await type('entry', '4170.00')
  await type('stop', '4162.00')
  // The strip reads again on its five-second beat; what he typed is still in the boxes when it does.
  await expect(panel.locator('[data-sizing-answer]')).toHaveText('Leg 2 · Allowed risk 500.00 USD · 0.61 lot — risks 488.00 USD · q 0.50', { timeout: 12_000 })

  await page.unroute('**/api/live/accounts/*/alerts*')
  const third = sizingOf({ ...PAID, pyramids: [{ symbol: 'XAUUSD', direction: 'LONG', legs: 2, at_risk: 0, earlier: [FIRST_LEG, { allowed_risk_minor: 50_000, room_before_minor: 200_000 }] }] })
  await answerGuard(page, watching(accountId, today, budgetOf(0), third))
  await type('entry', '4190.00')
  await type('stop', '4185.00')
  await expect(panel.locator('[data-sizing-answer]')).toHaveText('Leg 3 · Allowed risk 250.00 USD · 0.48 lot — risks 240.00 USD · q 0.50', { timeout: 12_000 })

  // A calculator: nothing was written, anywhere, by any of it.
  expect(sent).toEqual([])
  await expect(panel.getByText('A calculator: it places no order and saves nothing.')).toBeVisible()
})

test('says why an entry is not allowed — every reason — and shows no size beside it', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Sizing blocked', NO_RULES)
  const three = { symbol: 'XAUUSD', direction: 'LONG' as const, legs: 3, at_risk: 1, earlier: [FIRST_LEG, FIRST_LEG, FIRST_LEG] }
  const sizing = sizingOf({ pyramids: [three], lock_stops: [{ ticket: 'POSITION:386788801', symbol: 'XAUUSD', price_scale: 100, stop_scaled: 418_844 }] })
  await answerGuard(page, watching(accountId, today, budgetOf(200_000, 'active'), sizing))
  await openDayOf(page, accountId, today)

  const { panel, type } = await openPanel(page)
  await type('entry', '4150.00')
  await type('stop', '4140.00')
  await expect(panel.locator('[data-sizing-blocked]')).toHaveText([
    'No entry: the daily risk budget is used up.',
    'No new entries: the profit lock is on.',
    'No add: an earlier leg of this pyramid is not at break-even yet.',
    'No add: this pyramid already has its 2 adds.',
  ])
  await expect(panel.locator('[data-sizing-fact="lots"]')).toHaveCount(0)
  // "No entry" is the row's weight, never a colour (D-140): the same ink as the note above it.
  const blocked = panel.locator('[data-sizing-blocked]').first()
  expect(await blocked.evaluate((row) => getComputedStyle(row).fontWeight)).toBe('600')
  // While the lock holds: the stop, per open position, that would secure it.
  await expect(panel.locator('[data-sizing-lock-stop]')).toHaveText(['XAUUSD 386788801 → 4188.44'])
})

test('flags a first leg under his minimum R:R, and says the same as information for a setup with its own exit plan', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Sizing rr', NO_RULES)
  await answerGuard(page, watching(accountId, today, budgetOf(0), sizingOf()))
  await openDayOf(page, accountId, today)

  const { panel, type } = await openPanel(page)
  await type('entry', '4150.00')
  await type('stop', '4140.00')
  await type('target', '4175.00')
  await expect(panel.locator('[data-sizing-fact="rr"]')).toHaveText(' · R:R 2.50')
  await expect(panel.locator('[data-sizing-rr]')).toHaveCount(0)

  await type('target', '4160.00')
  await expect(panel.locator('[data-sizing-rr="below"]')).toHaveText('Below your minimum of 2.00.')
  // A setup with no exit plan of its own changes nothing: the flag stays a flag (session 6 — the select replaced the tick).
  await panel.getByLabel('Setup').selectOption({ label: 'No setup (discretionary)' })
  await expect(panel.locator('[data-sizing-rr="below"]')).toHaveText('Below your minimum of 2.00.')
  await panel.getByLabel('Setup').selectOption({ label: 'SP2L v1.0' })
  await expect(panel.locator('[data-sizing-rr="below"]')).toHaveCount(0)
  await expect(panel.locator('[data-sizing-rr="below-fixed-plan"]')).toHaveText('Below your minimum of 2.00 — this setup has its own exit plan.')
  // The size is still his to use: the flag is about the target, not about the entry.
  await expect(panel.locator('[data-sizing-fact="lots"]')).toContainText('1.00 lot')
  // No opening deal on the symbol yet: the lots hold the distance alone, and the panel says so (D-421).
  await expect(panel.locator('[data-sizing-cost="unknown"]')).toHaveText('The commission on this symbol is not known yet, so these lots leave no room for it.')
})

test('refuses what it cannot size: a stop on the wrong side, a size under the minimum volume, a price that does not read, deals not read', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Sizing refusals', NO_RULES)
  // 5.00 left of the budget: a first leg may risk 2.50 — at a 10.00 stop, 0.0025 lot.
  await answerGuard(page, watching(accountId, today, budgetOf(199_500), sizingOf()))
  await openDayOf(page, accountId, today)

  const { panel, type } = await openPanel(page)
  await type('entry', '4150.00')
  await type('stop', '4140.00')
  await expect(panel.locator('[data-sizing-size="too-small"]')).toHaveText('Not possible at this stop distance: the size is below the minimum volume.')
  await type('stop', '4160.00')
  await expect(panel.locator('[data-sizing-size="stop-side"]')).toHaveText('The stop must be on the losing side of the entry.')
  await type('stop', '41x0')
  await expect(panel.getByText('Enter a price like 4150.00.')).toBeVisible()

  await page.unroute('**/api/live/accounts/*/alerts*')
  await answerGuard(page, watching(accountId, today, null, null))
  await page.reload()
  await page.locator('[data-sizing] summary').click()
  await expect(page.locator('[data-sizing-blocked="not-read"]')).toHaveText('Today’s deals were not read, so nothing can be sized right now.')
})

test('is not drawn on a past day, nor while the guard is not watching this account', async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Sizing absent', NO_RULES)
  await answerGuard(page, watching(accountId, today, budgetOf(0), sizingOf()))
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-sizing]')).toHaveCount(0)

  await page.unroute('**/api/live/accounts/*/alerts*')
  await answerGuard(page, { state: 'absent', reason: 'terminal' })
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-guard="absent"]')).toBeVisible()
  await expect(page.locator('[data-sizing]')).toHaveCount(0)
})

test.describe('in Farsi', () => {
  test.use({ storageState: FARSI })

  test('the panel reads in Farsi with his words, its figures Latin and in order', async ({ page }) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Sizing fa', NO_RULES)
    const second = sizingOf({ pyramids: [{ symbol: 'XAUUSD', direction: 'LONG', legs: 1, at_risk: 1, earlier: [FIRST_LEG] }] })
    await answerGuard(page, watching(accountId, today, budgetOf(0), second))
    await openDayOf(page, accountId, today)

    const { panel, type } = await openPanel(page)
    await expect(panel.locator('summary')).toHaveText('حجم ورود بعدی')
    await type('entry', '4170.00')
    await type('stop', '4162.00')
    const answer = panel.locator('[data-sizing-answer]')
    await expect(answer).toContainText('لِگ')
    await expect(answer).toContainText('ریسک مجاز')
    await expect(answer.locator('bdi')).toHaveText(['2', '500.00 USD', 'q 0.50'])
    await expect(panel.locator('[data-sizing-blocked="earlier-leg"]')).toHaveText('افزایش حجم نکنید: یک لِگ قبلیِ این پیرامید هنوز سربه‌سر نشده است.')
    // §41's follow-up and §42's fifth answer, on the strip above the panel.
    await expect(page.locator('[data-phone="never"]')).toContainText('این حساب نوتیفیکیشن تلفن ندارد')
    await expect(page.locator('[data-budget]')).toContainText('بدون ثبت‌کننده:')
    await expect(page.locator('[data-budget]')).not.toContainText('فقط از رابط')
  })
})
