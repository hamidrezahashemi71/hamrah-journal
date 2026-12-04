import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { MOOD_ASK_PIN_KEY } from '../client/features/day-mood/moodAsked.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { guardNow } from './guard-now.ts'
import { openSettings, saveSettings } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **PROP-2 — the FeneFX challenge on screen** (D-672…D-679). The figures are the shared code's and the server's, held by
 * their tests (R30, R31, the sizing cap, the tracker, the trading days); this spec holds the screen:
 *
 * - Settings → «حساب» → «قوانین پراپ» saves FeneFX's 5 / 12 / 10 / 5 and reads them back, PROP-1's limits beside them.
 * - The header says «Phase 1 · target 10% · reached …% · trading days 0 of 5 · total drawdown 0.0% of 12%» — what is
 *   reached veiled with the balance on a prop account (G8), the rest not — and the breach banner at 12 % down.
 * - The strip says the two ceilings after PROP-1's line, in a span of its own.
 * - SURVIVE-1 (D-777, D-782): «سازگاری قوانین» above the forms names (a) while the ceilings are empty, and drops it the
 *   moment the save lands — no reload; R32's box says the survival risk it gives as it is typed.
 *
 * Red-proofs, each against this file alone: the prop form saving through the thresholds' route; the challenge line
 * drawn on an account with no phase; the banner drawn before the limit — each turned a case below red.
 */
/**
 * English, and the mood picker pinned shut as every spec has it — but **not** the veil's pin: what is reached is veiled
 * with the balance on a prop account (G8), and that is this spec's subject. (`day-rules.spec.ts` drops both, since the
 * picker is its subject; here the picker opening by itself would only cover the eye.)
 */
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, { name: MOOD_ASK_PIN_KEY, value: 'never' }] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const FENEFX = {
  prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod',
  prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'equity_sod', prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'static',
  prop_phase: '1', prop_target_bp: 1_000, prop_min_trading_days: 5,
  // SURVIVE-1 (0046): the prop-rules route takes the whole set — R32 off, no second chance, any setup.
  strategy_max_dd_r_hundredths: null, survival_safety_hundredths: 150, prop_chance_again: 0, allowed_setups: null,
}

async function setPropRules(page: Page, accountId: string, rules: Record<string, unknown>): Promise<void> {
  const response = await page.request.put(`/api/live/accounts/${accountId}/prop-rules`, { data: rules })
  expect(response.ok(), await response.text()).toBe(true)
}

test('«Prop rules» saves FeneFX’s ceilings and challenge, and reads them back', async ({ page }, testInfo) => {
  const accountId = await accountByApi(page, `FeneFX rules (${testInfo.project.name})`, NO_RULES)
  await openSettings(page, 'account', accountId)
  await page.reload()
  const form = page.locator('[data-prop-rules-form]')
  const box = (key: string) => form.locator(`[data-guard-setting="${key}"]`)
  await expect(box('dailyDd')).toHaveValue('')
  await expect(box('phase')).toHaveValue('none')
  const banner = page.locator('[data-settings-pane="account"] [data-rules-banner]')
  await expect(banner.locator('[data-rule-finding="a"]')).toBeVisible()

  await box('dailyDd').fill('5')
  await box('totalDd').fill('12')
  await box('target').fill('10')
  await box('minDays').fill('5')
  await box('phase').selectOption('1')
  await box('worstDd').fill('11')
  await expect(form.getByText('Survival risk 0.73 %')).toBeVisible()
  await saveSettings(page, 'account')
  // The ceilings are set: (a) goes without a reload; (e), the empty day end, is the account editor's and stays.
  await expect(banner.locator('[data-rule-finding="a"]')).toHaveCount(0)
  await expect(banner.locator('[data-rule-finding="e"]')).toBeVisible()

  const stored = await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json() as Record<string, unknown>
  expect(stored).toMatchObject({ ...FENEFX, strategy_max_dd_r_hundredths: 1_100, budget_bp: 200, max_trades_per_day: null })

  // Half a day is refused beside its box, and nothing is sent.
  await box('minDays').fill('4.5')
  await page.locator('[data-settings-save]').click()
  await expect(form.getByText('Enter a whole number of days from 1 to 365 — or leave it empty.')).toBeVisible()
  expect(await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json()).toMatchObject({ prop_min_trading_days: 5 })

  // Put back as stored, so nothing is unsaved (UX-6B's guard would ask before the reload), then read afresh.
  await box('minDays').fill('5')
  await expect(page.locator('[data-settings-save]')).toBeDisabled()
  await page.reload()
  await expect(box('dailyDd')).toHaveValue('5.00')
  await expect(box('totalDd')).toHaveValue('12.00')
  await expect(box('dailyBasis')).toHaveValue('equity_sod')
  await expect(box('totalMode')).toHaveValue('static')
  await expect(box('phase')).toHaveValue('1')
})

test('the header carries the challenge — what is reached veiled with the balance — and no line without a phase', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const plain = await accountByApi(page, `No challenge (${testInfo.project.name})`, NO_RULES)
  await openDayOf(page, plain, today)
  await expect(page.locator('[data-challenge]')).toHaveCount(0)

  const accountId = await accountByApi(page, `FeneFX header (${testInfo.project.name})`, NO_RULES)
  await setPropRules(page, accountId, FENEFX)
  await openDayOf(page, accountId, today)
  const line = page.locator('[data-challenge]')
  await expect(line).toHaveText('Phase 1 · target 10% · reached ••••% · trading days 0 of 5 · total drawdown 0.0% of 12%')
  await page.locator('[data-balance-eye]').click()
  await expect(line).toHaveText('Phase 1 · target 10% · reached 0.0% · trading days 0 of 5 · total drawdown 0.0% of 12%')
  await expect(page.locator('[data-prop-breach]')).toHaveCount(0)
})

test('12 % below the initial balance puts the breach banner on the header, and archiving the account takes it away', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `FeneFX breach (${testInfo.project.name})`, NO_RULES)
  await setPropRules(page, accountId, FENEFX)
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 0, loss_minor: 119_999 })
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-prop-breach]')).toHaveCount(0)

  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 0, loss_minor: 1 })
  await page.reload()
  const banner = page.locator('[data-prop-breach="R31"]')
  await expect(banner).toContainText('Account breached — simulation: no trading until next week')
  await expect(banner).toHaveAttribute('role', 'alert')

  expect((await page.request.post(`/api/accounts/${accountId}/archive`)).ok()).toBe(true)
  await page.reload()
  await expect(page.locator('[data-prop-breach]')).toHaveCount(0)
})

test('the guard’s now says the two ceilings, each an emphasised measure of its own, and no PROP-1 line', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `FeneFX strip (${testInfo.project.name})`, NO_RULES)
  const guard: GuardStatus = {
    state: 'watching', account_id: accountId, login: 96_440, at: `${today}T12:30:00+03:30`, broker_day: today, trades: null,
    unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
    budget: { budget_minor: 20_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 }, lock: null },
    sizing: { per_trade_minor: 10_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} },
    prop: null, day_pnl_minor: -12_000, balance_at_day_start_minor: 1_000_000, reader: 'answering', recorded_at: null, moves_at: null,
    calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
    prop_drawdown: {
      daily: {
        limit_bp: 500, setting: 'equity_sod', freeze: null, basis: { state: 'known', basis_minor: 1_000_000, from: 'balance' },
        ceiling: { limit_bp: 500, base_minor: 1_000_000, limit_minor: 50_000, used_minor: 12_000, room_minor: 38_000 },
      },
      total: { mode: 'static', limit_bp: 1_200, base_minor: 1_000_000, limit_minor: 120_000, used_minor: 4_000, room_minor: 116_000 },
    },
  }
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard } }))
  await openDayOf(page, accountId, today)
  // GUARD-BOX-1 (D-1141, his ruling of 2026-11-23: four emphasised numbers): the notices row's one ceilings span is two
  // measures of the guard's now — each its figure, «of», its limit, and the ceilings' hint as its tooltip.
  const ceilings = (await guardNow(page)).locator('[data-prop-ceilings]')
  await expect(ceilings).toHaveText(['Daily drawdown 1.2 % of 5 %', 'Total drawdown 0.4 % of 12 %'])
  await expect(ceilings.nth(0)).toHaveAttribute('data-prop-ceilings', 'daily')
  await expect(ceilings.nth(1)).toHaveAttribute('data-prop-ceilings', 'total')
  await expect(ceilings.nth(0)).toHaveAttribute('data-measure-state', 'calm')
  await expect(ceilings.nth(0)).toHaveAttribute('title', 'The prop firm’s own ceilings — your own budget fires first. Daily: from the broker’s midnight. Total: below its base.')
  await expect(page.locator('[data-prop]')).toHaveCount(0)
})
