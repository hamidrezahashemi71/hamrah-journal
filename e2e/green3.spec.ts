import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { unfoldAll } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **GREEN-3 on screen** (D-682…D-688). The rules are the server's and the shared code's, held by their tests (the
 * verdict, the urge window, R17, the facts); this spec holds the screen:
 *
 * - «Missed» on an open plan — under its closure control's ▾ since UX-11A1 — marks it: the plan says so, with no verdict
 *   while there are no bars (this run has no connector), and stops offering the control; «Undo» puts it back.
 * - «End the day» in the guard strip — the stop's square since PAUSE-1 (D-1123) — says what ending does, asks why, ends the
 *   day and says how; nothing takes it back (his Q1 = B, 2026-11-25 17:27: the stop is final for the day). «first touch» in
 *   a plan's form shows his FIRST_TOUCH warning — the sizing panel that showed it left the day status (UX-10A item 4,
 *   D-1015; his ruling: the warning moved to where an entry type is picked).
 *
 * Red-proofs, each against this file alone: the missed line drawn without the mark; the DAY_END row not raised after
 * the end (at the time of the panel); the first-touch row drawn for every entry type in the plan form — each turned a
 * case below red.
 */
// English, with the harness's two pins: the mood picker stays shut and the balance unveiled (`harness-pins.ts`).
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

/** The guard watching this account, today — what the strip and the sizing panel read (as `day-rules.spec.ts`). */
async function answerGuard(page: Page, accountId: string, day: string): Promise<void> {
  const guard: GuardStatus = {
    state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day, trades: { n: 0, max: 5 },
    unavailable: [], unpriced: [], scale_differs: [], no_recorder: ['R16'],
    budget: { budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 }, lock: null },
    sizing: { per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} },
    prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 10_000_000, reader: 'never', recorded_at: null, moves_at: null,
    calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  }
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard } }))
}

test('«Missed» marks an open plan, says no verdict without bars, and «Undo» puts it back', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Missed (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, {
    account_id: accountId, kind: 'PLAN', day: today, occurred_at: `${today}T10:28:00+03:30`, timeframe: 'M5', body: 'sell the retest',
    symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 416_000, stop_price_scaled: 416_500, target_price_scaled: 415_000, entry_type: 'FIRST_TOUCH',
  })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const card = page.locator(`[data-card-id="${plan.id}"]`)
  await expect(card.locator('[data-entry-type="FIRST_TOUCH"]')).toHaveText('Entry type: First touch')

  // «Missed» is an item of the plan's closure control since UX-11A1 item 8 (D-1029): only its place moved.
  await card.locator('[data-plan-closure-more]').click()
  await page.locator('[data-plan-closure-menu] [data-missed-mark]').click()
  await expect(card.locator('[data-plan-missed="UNREAD"]').first()).toContainText('Not read yet')
  await expect(card.locator('[data-plan-closure-control]')).toHaveCount(0)

  await card.locator('[data-missed-undo]').first().click()
  await expect(card.locator('[data-plan-missed]')).toHaveCount(0)
  await expect(card.locator('[data-plan-closure-more]')).toBeVisible()
})

// Changed by his word (PAUSE-1 Q1 = B, D-1123): the case took the end back with «Undo»; the stop is now final for the day.
test('«End the day» says what ending does, ends it and says how — and nothing takes it back', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Day end (${testInfo.project.name})`, NO_RULES)
  await answerGuard(page, accountId, today)
  await openDayOf(page, accountId, today)

  await expect(page.locator('[data-day-end]')).toHaveAttribute('aria-label', 'End the day')
  await page.locator('[data-day-end]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-day-end-orders="0"]')).toHaveText('The journal has no pending order in MetaTrader now.')
  await expect(dialog.locator('[data-day-end-final]')).toHaveText('This cannot be undone today.')
  await expect(dialog.locator('[data-day-end-save]')).toBeDisabled()
  await dialog.locator('[data-chips="day-end"] [data-chip="TWO_TRADES"]').click()
  await dialog.locator('[data-day-end-note]').fill('two clean executions')
  await dialog.locator('[data-day-end-save]').click()
  await expect(page.locator('[data-day-ended="TWO_TRADES"]')).toContainText('Day ended — Two trades')
  await expect(page.locator('[data-day-end-undo]')).toHaveCount(0)
  await expect(page.locator('[data-day-end]')).toHaveCount(0)
})

/** His «تاچ اول» warning, in a plan's form (GREEN-3 A; moved from the sizing panel, UX-10A item 4, D-1015). */
test('«first touch» picked in a plan’s form shows his warning — a warning only, for that entry type alone', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `First touch (${testInfo.project.name})`, NO_RULES)
  await openDayOf(page, accountId, today)
  await newCardButton(page, 'PLAN').click()
  const form = page.getByRole('dialog')
  await expect(form.locator('[data-plan-gate="FIRST_TOUCH"]')).toHaveCount(0)
  await form.locator('[data-chips="entry-type"] [data-chip="FIRST_TOUCH"]').click()
  await expect(form.locator('[data-plan-gate="FIRST_TOUCH"]')).toHaveText('⚠ تاچ اول — دو برندهٔ تاچ اول هر دو زیر 0.5R بودند')
  await form.locator('[data-chips="entry-type"] [data-chip="SECOND_ENTRY"]').click()
  await expect(form.locator('[data-plan-gate="FIRST_TOUCH"]')).toHaveCount(0)
})

/**
 * **Today's untagged trades, at «پایان روز»** (PLAY-1A item 1.3; the owner's ruling Q3, D-993) — his journey: nothing asks
 * in-session; once he ends the day, the trade that names no play is listed under «Day ended», and one press settles it.
 * A trade that already names «بدون پلی» is never listed. Red-proof, against this file alone: the list drawn before the end.
 */
test('«End the day» lists today’s trades with no play under it, and one press settles each (PLAY-1A)', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Untagged (${testInfo.project.name})`, NO_RULES)
  const position = { account_id: accountId, kind: 'TRADE', day: today, timeframe: 'M1', symbol: 'XAUUSD', direction: 'LONG' } as const
  const untagged = await postCard(page, { ...position, occurred_at: `${today}T10:40:00+03:30`, body: 'no plan' })
  await postCard(page, { ...position, occurred_at: `${today}T10:50:00+03:30`, body: 'his own call', setup_id: 'NONE' })
  await answerGuard(page, accountId, today)
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-day-end]')).toBeVisible()
  await expect(page.locator('[data-untagged-today]'), 'in-session, nothing asks').toHaveCount(0)

  await page.locator('[data-day-end]').click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('[data-chips="day-end"] [data-chip="MANUAL"]').click()
  await dialog.locator('[data-day-end-save]').click()
  const list = page.locator('[data-untagged-today]')
  await expect(list.locator('p')).toHaveText('Today’s trades with no play: 1 — one press each')
  const row = list.locator(`[data-untagged-trade="${untagged.id}"]`)
  await expect(row).toContainText('Long')
  await row.locator('[data-chip="NONE"]').click()
  await expect(list).toHaveCount(0)
  const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: { id: string; setup_id: string | null }[] }
  expect(day.cards.find((card) => card.id === untagged.id)?.setup_id).toBe('NONE')
})
