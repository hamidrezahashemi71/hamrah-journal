import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { BudgetStatus, GuardStatus } from '../shared/live-guard/status.ts'
import type { AlertEvent } from '../shared/schemas/alert-event.ts'
import { ALERTS_OPEN_STORAGE_KEY } from '../client/features/live-guard/alertFold.ts'
import type { AlertPush } from '../shared/schemas/alert-push.ts'
import type { MutedToday, TelegramSkip } from '../shared/schemas/telegram-prefs.ts'
import type { TelegramSend } from '../shared/schemas/telegram-send.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { guardLine, guardNow } from './guard-now.ts'
import { loss, postCard, todayAndYesterday } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **The live guard's strip on the day view** (5L-A).
 *
 * **What is stubbed and what is real, said plainly.** A test run starts no guard (`HAMRAH_LIVE_GUARD=off`, D-386) and
 * has no connector to guard (D-241), so the real server answers "no alerts, guard off" — and the first test below is
 * that real answer: nothing is drawn and nothing is asked twice. For the rest, the **alerts read** is answered in the
 * browser with the rows a guard would have written: the figures are the engine's own, proved in
 * `shared/live-guard/*.test.ts`, and that a tick stores them is `server/live/tick.integration.test.ts`'s. What this
 * proves is the screen.
 */

type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

/**
 * The day's alerts are an accordion, folded by default (FIELD-2, D-630). The tests before the fold's own read the whole
 * list, so each opens it the way he would once — by its stored state, set before the page loads. A test tagged
 * `@folded` starts from the default instead.
 */
test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.tags.includes('@folded')) return
  await page.addInitScript((key) => { window.localStorage.setItem(key, 'open') }, ALERTS_OPEN_STORAGE_KEY)
})

const alertOf = (accountId: string, day: string, number: number, overrides: Partial<AlertEvent>): AlertEvent => ({
  id: `5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f2${String(number)}`, account_id: accountId, rule: 'R3', level: 2, subject: 'POSITION:386788801', step: 0,
  broker_day: day, broker_time: `${day}T11:46:38`, day, occurred_at: `${day}T12:1${String(number)}:38+03:30`,
  measured: { symbol: 'XAUUSD', volume_lots_hundredths: 5, seconds_without_stop: 120 }, ...overrides,
})

/** His afternoon: half the daily limit gone, a trade with no stop, and one over the per-trade risk. */
const theAlerts = (accountId: string, day: string): AlertEvent[] => [
  alertOf(accountId, day, 1, { rule: 'R1', level: 1, subject: '', step: 50, measured: { day_pnl_minor: -10_050, limit_minor: 20_100 } }),
  alertOf(accountId, day, 2, {}),
  alertOf(accountId, day, 3, {
    rule: 'R4', level: 2, subject: '385816903', measured: { symbol: 'XAUUSD', direction: 'LONG', positions: 1, risk_minor: 19_050, limit_minor: 10_000, halved_by_drawdown: 0 },
  }),
  alertOf(accountId, day, 4, { rule: 'R2', level: 3, subject: 'POSITION:386900001', measured: { symbol: 'XAUUSD', volume_lots_hundredths: 10 } }),
]

/** The Telegram side of the answer (FIELD-1C): read at every answer, so a test may change it between two reads. */
interface TelegramSide { telegram: TelegramSend[]; telegram_skips: TelegramSkip[]; muted_today: MutedToday[] }

async function answerAlerts(page: Page, alerts: AlertEvent[], guard: GuardStatus, pushes: AlertPush[] = [], side?: TelegramSide): Promise<{ asked: () => number }> {
  let asked = 0
  await page.route('**/api/live/accounts/*/alerts*', async (route: Route) => {
    asked += 1
    await route.fulfill({ json: { alerts, pushes, telegram: side?.telegram ?? [], telegram_skips: side?.telegram_skips ?? [], muted_today: side?.muted_today ?? [], ignored_news: [], guard } })
  })
  return { asked: () => asked }
}

const watching = (accountId: string, day: string, reader: 'answering' | 'silent' | 'never' = 'answering'): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day,  trades: null,
  unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, day_pnl_minor: -10_050, balance_at_day_start_minor: 1_005_000, reader, recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
})

/**
 * The addendum's budget (5L-B1): 2,000.00, 496.00 used, the lock still waiting. Against `watching`'s day start of 10,050.00
 * (not the addendum's 100,000.00) — read only with the balance shown; a hidden-balance case must set its own day start.
 */
const BUDGET: BudgetStatus = {
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 49_600, used_minor: 49_600 },
  lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: -49_600 } },
}
const withBudget = (guard: GuardStatus, budget: BudgetStatus, no_recorder: ('R16')[] = []): GuardStatus =>
  (guard.state === 'watching' ? { ...guard, budget, no_recorder } : guard)

const pushOf = (alert: AlertEvent, state: AlertPush['state'], error_code: number | null = null): AlertPush => ({
  alert_id: alert.id, state, line_id: state === 'pending' || error_code === -3 ? null : '0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20', error_code, updated_at: alert.occurred_at,
})

test('with no guard running and no alerts, the day view keeps the strip’s place, says nothing in it, and asks once', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard off', NO_RULES)
  const reads: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/live/')) reads.push(request.url())
  })
  await openDayOf(page, accountId, today)
  await expect.poll(() => reads.length).toBeGreaterThan(0)
  const settled = reads.length
  // The strip keeps its rows' place (FIELD-3, D-638) and says nothing in them: no guard line, no alert.
  await expect(page.locator('[data-alert-strip] [data-alert-summary]')).toHaveText('0 alerts')
  await expect(page.locator('[data-guard]')).toHaveCount(0)
  await expect(page.locator('[data-strip-row="guard"]')).toBeEmpty()
  await expect(page.locator('[data-alert-strip] [data-alert]')).toHaveCount(0)
  // Longer than the strip's five-second beat: with the guard off there is nothing to wait for, so nothing is asked.
  await page.waitForTimeout(6_000)
  expect(reads.length).toBe(settled)
})

test('today’s alerts read as rows: when, which rule, and the figures — and the guard says it is watching', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard on', NO_RULES)
  await answerAlerts(page, theAlerts(accountId, today), watching(accountId, today))
  await openDayOf(page, accountId, today)

  const strip = page.locator('[data-alert-strip]')
  // GUARD-BOX-1 (D-1141): «وضعیت روز» keeps one faint line — here the guard in two words, no budget or most set — and
  // its press opens the guard's now, whose sentence is the one this line used to be.
  await expect(guardLine(page)).toHaveText('Watching 12:30')
  await expect((await guardNow(page)).locator('[data-guard="watching"]')).toHaveText('Live guard is watching MetaTrader — last checked 12:30.')
  const rows = strip.locator('[data-alert]')
  await expect(rows).toHaveText([
    '12:11R1Daily loss at 50% of your limit: 100.50 USD of 201.00 USD.',
    '12:12R3XAUUSD has had no stop for 2 min.',
    '12:13R4Risk open on XAUUSD long is 190.50 USD — over your 100.00 USD per trade.',
    '12:14R2XAUUSD 0.10 lot was opened after the daily limit was reached.',
  ])
  await expect(rows.nth(3)).toHaveAttribute('data-alert-level', '3')
  // Level is weight, never colour: the level-3 row is bold, and its ink is the same as a level-1 row's (D-140).
  const ink = (index: number) => rows.nth(index).evaluate((row) => getComputedStyle(row).color)
  expect(await ink(3)).toBe(await ink(0))
  expect(await rows.nth(3).evaluate((row) => getComputedStyle(row).fontWeight)).toBe('600')
})

/** 5L-A-2: an alert that did not reach his phone says so on its own row; one that did, or is on its way, says nothing. */
test('an alert that could not be pushed stays marked as unsent, with why', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard unsent', NO_RULES)
  const alerts = theAlerts(accountId, today)
  const [, noStop, risk, afterLimit] = alerts
  if (noStop === undefined || risk === undefined || afterLimit === undefined) throw new Error('fixture')
  await answerAlerts(page, alerts, watching(accountId, today), [pushOf(noStop, 'sent'), pushOf(risk, 'unsent', 4517), pushOf(afterLimit, 'unsent', -1)])
  await openDayOf(page, accountId, today)

  const rows = page.locator('[data-alert]')
  await expect(rows).toHaveCount(4)
  await expect(rows.locator('[data-push="unsent"]')).toHaveText([
    ' Not sent to your phone: MetaTrader refused it (4517).',
    ' Not sent to your phone: the recorder did not pick it up in time.',
  ])
  await expect(rows.nth(1).locator('[data-push]')).toHaveCount(0)
  await expect(rows.nth(2)).toContainText('over your 100.00 USD per trade. Not sent to your phone')
  // The recorder is answering, so nothing is said about the account as a whole — in the guard's now, where it would be.
  const now = await guardNow(page)
  await expect(now.locator('[data-guard="watching"]')).toBeVisible()
  await expect(page.locator('[data-phone]')).toHaveCount(0)
})

/** FeneCup: expert advisors are forbidden, so no alert can reach his phone — said once, not under every alert. */
test('an account with no recorder says once that it has no phone alerts, and marks no alert', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard no recorder', NO_RULES)
  const alerts = theAlerts(accountId, today).slice(1, 2)
  await answerAlerts(page, alerts, watching(accountId, today, 'never'), alerts.map((alert) => pushOf(alert, 'unsent', -3)))
  await openDayOf(page, accountId, today)

  const now = await guardNow(page)
  await expect(now.locator('[data-phone="never"]')).toHaveText('No phone alerts on this account: no recorder runs in its MetaTrader. Alerts show here and as a Windows notification.')
  await expect(page.locator('[data-phone="never"]')).toHaveCount(1)
  await expect(page.locator('[data-guard="watching"]')).toHaveCount(1)
  await expect(page.locator('[data-push]')).toHaveCount(0)

  await page.unroute('**/api/live/accounts/*/alerts*')
  await answerAlerts(page, [], watching(accountId, today, 'silent'))
  await page.reload()
  // The press is remembered: the guard's now is still open after the reload.
  await expect((await guardNow(page)).locator('[data-phone="silent"]')).toHaveText('Phone alerts are not going out: the recorder in MetaTrader has stopped answering.')
})

/** 5L-B1: the budget's one line — B, the risk used and what is left, and the profit lock — and its rules as rows. */
test('today’s budget reads in one line, and its alerts as rows', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard budget', NO_RULES)
  const alerts = [
    alertOf(accountId, today, 1, { rule: 'R15', subject: '', measured: { budget_minor: 200_000, risk_per_trade_minor: 100_000, lock_trigger_minor: 200_000, lock_level_minor: 100_000, halved_by_drawdown: 0, in_drawdown: 0 } }),
    alertOf(accountId, today, 2, { rule: 'R9', level: 3, subject: '1+2', measured: { used_minor: 200_001, budget_minor: 200_000, positions: 2, halved_by_drawdown: 0 } }),
    alertOf(accountId, today, 3, { rule: 'R16', level: 3, measured: { symbol: 'XAUUSD', price_scale: 100, from_scaled: 414_000, to_scaled: 413_500 } }),
    alertOf(accountId, today, 4, { rule: 'R14', level: 2, subject: '', step: 15, measured: { open_positions: 2, seconds_left: 900, rollover_minute: 1_435 } }),
  ]
  await answerAlerts(page, alerts, withBudget(watching(accountId, today), BUDGET))
  await openDayOf(page, accountId, today)

  // GUARD-BOX-1 (D-1141, his ruling of 2026-11-23): the budget's line is the guard's now — the risk left as an
  // emphasised pair, §42's whole sentence its tooltip, the lock a small line under the measures — and the faint line's
  // share of it.
  await expect(guardLine(page)).toHaveText('Risk left 75 % Watching 12:30')
  const now = await guardNow(page)
  await expect(now.locator('[data-budget]')).toHaveText('Risk left 1,504.00 of 2,000.00 USD')
  await expect(now.locator('[data-budget]')).toHaveAttribute('title', 'Daily risk budget 2,000.00 USD · used 496.00 USD · left 1,504.00 USD.')
  await expect(now.locator('[data-budget]')).toHaveAttribute('data-measure-state', 'calm')
  await expect(now.locator('[data-guard-small]')).toHaveText(['Profit lock at +2,000.00 USD.'])
  await expect(page.locator('[data-alert]')).toHaveText([
    '12:11R15Today: daily risk budget 2,000.00 USD. Risk per trade 1,000.00 USD. Profit lock at +2,000.00 USD, keeping 1,000.00 USD.',
    '12:12R9Risk used today is 2,000.01 USD — over your daily risk budget of 2,000.00 USD. 2 positions together.',
    '12:13R16XAUUSD: the stop was moved away from price, 4140.00 to 4135.00.',
    '12:14R14Open positions: 2 — the broker’s day ends in 15 min.',
  ])
})

/** 5L-B2: the pyramid's three rules, each with the leg, the risk or the count it measured. */
test('the pyramid’s alerts read as rows', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard pyramid', NO_RULES)
  const alerts = [
    alertOf(accountId, today, 1, { rule: 'R10', subject: 'POSITION:2', measured: { symbol: 'XAUUSD', volume_lots_hundredths: 62, leg_index: 2, legs_at_risk: 1 } }),
    alertOf(accountId, today, 2, { rule: 'R11', subject: 'POSITION:2', measured: { symbol: 'XAUUSD', volume_lots_hundredths: 64, leg_index: 2, risk_minor: 51_200, allowed_risk_minor: 50_000, step_risk_minor: 800, room_before_minor: 200_000, q_hundredths: 50 } }),
    alertOf(accountId, today, 3, { rule: 'R12', subject: 'POSITION:4', measured: { symbol: 'XAUUSD', volume_lots_hundredths: 100, adds: 3, max_adds: 2 } }),
  ]
  await answerAlerts(page, alerts, watching(accountId, today))
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-alert]')).toHaveText([
    '12:11R10XAUUSD: leg 2 was added while an earlier leg is not at break-even.',
    '12:12R11XAUUSD: leg 2 risks 512.00 USD — over the 500.00 USD the formula allows.',
    '12:13R12XAUUSD: add 3 — your maximum is 2.',
  ])
})

/** A position with no stop: the risk used is not a number, and the line says so instead of printing one. */
test('a budget whose risk is not known says why, a locked day says what the stops keep, and a connector-only account says so', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard budget unknown', NO_RULES)
  const unknown = { state: 'unknown', reason: 'no-stop' } as const
  const stopless: BudgetStatus = { budget_minor: 100_000, halved: true, used: unknown, lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: unknown } }
  await answerAlerts(page, [], withBudget(watching(accountId, today, 'never'), stopless, ['R16']))
  await openDayOf(page, accountId, today)
  // GUARD-BOX-1 (D-1141): what was one line is the risk left — «?», in the warning state — with §42's sentence as its
  // tooltip, and the small lines under it in §2.2's order: the lock, halved, from the connector only, the phone.
  await expect(guardLine(page)).toHaveText('Risk left ? Watching 12:30')
  const now = await guardNow(page)
  await expect(now.locator('[data-budget]')).toHaveText('Risk left ? of 1,000.00 USD')
  await expect(now.locator('[data-budget]')).toHaveAttribute('title', 'Daily risk budget 1,000.00 USD · risk used is unknown: an open position has no stop.')
  await expect(now.locator('[data-budget]')).toHaveAttribute('data-measure-state', 'unknown')
  await expect(now.locator('[data-guard-small]')).toHaveText([
    'Profit lock at +2,000.00 USD.',
    'Halved today: the day began in drawdown.',
    'From the connector only: R16 is not available on this account, which has no recorder.',
    'No phone alerts on this account: no recorder runs in its MetaTrader. Alerts show here and as a Windows notification.',
  ])

  await page.unroute('**/api/live/accounts/*/alerts*')
  const locked: BudgetStatus = { ...BUDGET, lock: { state: 'active', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 90_000 } } }
  await answerAlerts(page, [], withBudget(watching(accountId, today), locked))
  await page.reload()
  await expect((await guardNow(page)).locator('[data-guard-small="lock"]')).toHaveText('Profit lock is on: no new entries. Your stops keep 900.00 USD of 1,000.00 USD.')
})

/**
 * INSTR-1: an open symbol whose risk is not computed has one of two causes, and each is said truthfully — the account
 * does not define the symbol (and where to define it), or defines it at another scale than its terminal quotes
 * (`scale_differs`, a subset of `unpriced`). The budget line's reason says the same thing in its own clause.
 * Red-proof, against this file alone: every unpriced symbol said as "not defined" turned the first assertion red.
 */
/**
 * The stub's own answer to the page's alerts read — armed before a load, awaited before an assertion, so the assertion's
 * wait starts once the page holds what it is to draw (FLAKY-5, D-1063; FLAKY-3's `firstRead`, D-1010).
 */
const alertsAnswered = (page: Page): Promise<unknown> =>
  page.waitForResponse((answer) => /^\/api\/live\/accounts\/[^/]+\/alerts$/.test(new URL(answer.url()).pathname))

test('an open symbol the account does not define, and one it defines at another scale, are each said as what they are', async ({ page }) => {
  const { today } = todayAndYesterday()
  // The page's day is the spec's (FLAKY-5, D-1063). Run 2026-11-21 23:58's shard 4 reached this test at ~23:59:50 and
  // ran past local midnight: `today` was read here before it, the page's `localDay()` after it, so the strip took the
  // day for a past one, drew no live status, and the lines never came. Its timers still run: the guard's beat is as before.
  await page.clock.setFixedTime(new Date(`${today}T12:31:00+03:30`))
  const accountId = await accountByApi(page, 'Guard unpriced', NO_RULES)
  const guard = watching(accountId, today)
  const both = guard.state === 'watching' ? { ...guard, unpriced: ['BTCUSD', 'XAUUSD'], scale_differs: ['XAUUSD'] } : guard
  const unknown: BudgetStatus = { budget_minor: 100_000, halved: false, used: { state: 'unknown', reason: 'unpriced' }, lock: null }
  await answerAlerts(page, [], withBudget(both, unknown))
  await page.goto(`/#/accounts/${accountId}/${today.slice(0, 7)}?day=${today}`)
  const first = alertsAnswered(page) // armed after the goto: `openDayOf` reloads, and it is the reloaded page that draws
  await page.reload()
  await first
  await expect(newCardButton(page, 'PLAN')).toBeEnabled()

  const now = await guardNow(page)
  const status = now.locator('[data-guard="watching"]')
  await expect(status.locator('[data-guard-unpriced]')).toHaveText([
    'Risk is not computed for BTCUSD: this account does not define it. Define it from MetaTrader, on the MetaTrader page.',
    'Risk is not computed for XAUUSD: this account’s definition and the terminal quote it at different scales. The guard’s other rules still run.',
  ])
  // GUARD-BOX-1 (D-1141): the budget's sentence is the risk line's tooltip; the line says «?» of the budget.
  await expect(now.locator('[data-budget]')).toHaveText('Risk left ? of 1,000.00 USD')
  await expect(now.locator('[data-budget]')).toHaveAttribute('title', 'Daily risk budget 1,000.00 USD · risk used is unknown: this account has no usable definition of an open symbol.')

  // Only the scale differs: the sentence about defining is not said, because the symbol is defined.
  await page.unroute('**/api/live/accounts/*/alerts*')
  await answerAlerts(page, [], guard.state === 'watching' ? { ...guard, unpriced: ['XAUUSD'], scale_differs: ['XAUUSD'] } : guard)
  const again = alertsAnswered(page)
  await page.reload()
  await again
  await expect(status.locator('[data-guard-unpriced]')).toHaveText(['Risk is not computed for XAUUSD: this account’s definition and the terminal quote it at different scales. The guard’s other rules still run.'])
})

test('today’s alerts are read again on the guard’s beat, and a new one appears without a reload', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard beat', NO_RULES)
  const alerts = theAlerts(accountId, today).slice(0, 1)
  const reads = await answerAlerts(page, alerts, watching(accountId, today))
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-alert]')).toHaveCount(1)
  const before = reads.asked()

  alerts.push(alertOf(accountId, today, 2, {}))
  await expect(page.locator('[data-alert]')).toHaveCount(2, { timeout: 12_000 })
  expect(reads.asked()).toBeGreaterThan(before)
})

/**
 * 5L-B. A card the guard wrote by itself: the guard's status says when it last wrote, and the page re-reads its cards
 * on the same beat. The card here is put in the journal through the API — as a tick's write is, behind the page's back —
 * and only then does the stubbed status move.
 */
test('a card written behind the page appears without a reload, once the guard says it has written', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard records', NO_RULES)
  let guard: GuardStatus = watching(accountId, today)
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard } }))
  await openDayOf(page, accountId, today)
  await expect(guardLine(page)).toHaveAttribute('data-guard-word', 'watching')

  await postCard(page, loss(accountId, today, 1_035))
  // The status has not moved: two beats pass and the page has asked for nothing of its cards.
  await page.waitForTimeout(11_000)
  await expect(page.locator('article')).toHaveCount(0)

  if (guard.state === 'watching') guard = { ...guard, recorded_at: `${today}T12:31:00+03:30` }
  await expect(page.locator('article')).toHaveCount(1, { timeout: 12_000 })
})

test('a silent guard says why: MetaTrader is not running, or is on an account the journal does not know', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard waiting', NO_RULES)
  await answerAlerts(page, [], { state: 'absent', reason: 'terminal' })
  await openDayOf(page, accountId, today)
  // GUARD-BOX-1 (D-1141): the faint line says it in two words; its press, the whole sentence.
  await expect(guardLine(page)).toHaveText('Waiting')
  await expect((await guardNow(page)).locator('[data-guard="absent"]')).toHaveText('Live guard is waiting: MetaTrader is not running.')

  await page.unroute('**/api/live/accounts/*/alerts*')
  await answerAlerts(page, [], { state: 'unbound', login: 96_938 })
  await page.reload()
  await expect(guardLine(page)).toHaveText('Idle')
  await expect((await guardNow(page)).locator('[data-guard="unbound"]')).toHaveText('Live guard is idle: MetaTrader is on account 96938, which no journal account is linked to.')
})

test('a past day keeps its alerts as a record, with nothing said about now', async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard record', NO_RULES)
  await answerAlerts(page, theAlerts(accountId, yesterday).slice(1, 2), watching(accountId, today))
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-alert]')).toHaveText(['12:12R3XAUUSD has had no stop for 2 min.'])
  await expect(page.locator('[data-guard]')).toHaveCount(0)
  // The faint line's row keeps its place on a past day, blank (D-638 as amended, D-1141).
  await expect(page.locator('[data-strip-row="guard"]')).toBeEmpty()
})

/**
 * **Consecutive repeats of one alert are one row, opening to all of them** (PLAN-1 item 9) — and **R20's sentence**.
 * His FeneFX evening of 2026-10-12, as the rows a guard wrote: R13a every minute for five minutes, the money his stops
 * secured creeping up under one unchanged sentence; then two alternatives of one scenario both open.
 *
 * Display only: all six rows are in the page before and after, and the day's own count is the log's.
 */
test('five repeats of one alert read as one row that opens to the five, and R20 says what it saw', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard repeats', NO_RULES)
  const lock = (number: number, secured_minor: number): AlertEvent =>
    alertOf(accountId, today, number, { rule: 'R13a', level: 2, subject: '', step: number, measured: { secured_minor, lock_level_minor: 100_000, open_positions: 1 } })
  const alerts = [
    lock(1, 61_200), lock(2, 61_950), lock(3, 62_400), lock(4, 62_400), lock(5, 63_100),
    alertOf(accountId, today, 6, { rule: 'R20', level: 2, subject: '386000101+386000102', measured: { symbol: 'XAUUSD', alternatives: 2 } }),
  ]
  await answerAlerts(page, alerts, watching(accountId, today))
  await openDayOf(page, accountId, today)

  const strip = page.locator('[data-alert-strip]')
  const run = strip.locator('[data-alert-run="R13a"]')
  await expect(run).toHaveCount(1)
  await expect(run).toHaveAttribute('data-alert-run-count', '5')
  // One line for the five: first minute to last, the rule and how many, and the sentence once.
  await expect(run.locator('summary')).toHaveText('12:11–12:15R13a ×5Profit lock: your stops do not keep 1,000.00 USD yet.')
  await expect(run.locator('summary')).toHaveAttribute('data-alert-level', '2')

  // Every row is still in the page — six of them — and the five are folded away until he opens the run.
  const rows = strip.locator('[data-alert]')
  await expect(rows).toHaveCount(6)
  await expect(run.locator('[data-alert]').first()).toBeHidden()
  await expect(rows.last()).toHaveText('12:16R20Two alternatives of one scenario are open at once (XAUUSD): possible hedge or double risk.')
  await expect(rows.last()).toBeVisible()

  await run.locator('summary').click()
  await expect(run.locator('[data-alert]')).toHaveText([1, 2, 3, 4, 5].map((minute) => `12:1${String(minute)}R13aProfit lock: your stops do not keep 1,000.00 USD yet.`))
  await expect(run.locator('[data-alert]').last()).toBeVisible()

  // And closed again by the same press: nothing was removed by looking.
  await run.locator('summary').click()
  await expect(run.locator('[data-alert]').first()).toBeHidden()
  await expect(rows).toHaveCount(6)
})

/** A repeat that did not reach his phone is never folded away: it stands in a row of its own, saying so. */
test('an alert that was not pushed breaks a run of repeats and stays in sight', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard repeats unsent', NO_RULES)
  const alerts = [1, 2, 3, 4, 5].map((number) =>
    alertOf(accountId, today, number, { rule: 'R13a', level: 2, subject: '', step: number, measured: { secured_minor: 61_200, lock_level_minor: 100_000, open_positions: 1 } }))
  await answerAlerts(page, alerts, watching(accountId, today), [pushOf(alerts[2] as AlertEvent, 'unsent', 4014)])
  await openDayOf(page, accountId, today)

  const strip = page.locator('[data-alert-strip]')
  await expect(strip.locator('[data-alert-run]')).toHaveCount(2)
  await expect(strip.locator('[data-alert-run] summary')).toContainText(['12:11–12:12R13a ×2', '12:14–12:15R13a ×2'])
  const alone = strip.locator('ul > [data-alert]').filter({ has: page.locator('[data-push="unsent"]') })
  await expect(alone).toHaveCount(1)
  await expect(alone).toBeVisible()
  await expect(alone).toContainText('12:13R13a')
})

/**
 * **The Telegram gate on the screen** (FIELD-1C, D-585, D-586): the run of R13a his screenshot had — one sent, four held
 * back as repeats — says so on its line's tooltip, and the alert's voice on that line silences it for the broker day and
 * undoes it from the same place. Since DESK-NOTIFY-1B (D-1137) the voice is the `Speaker`: no words on the line, its name and
 * its two tooltips §150 rows 8–10, `aria-pressed` the voice ON (its sense flipped, by design), `data-mute-today` still `on` =
 * silenced. Every row stays in the page throughout: the screen never hides an alert.
 */
test('a run the gate held back counts its unsent messages, and its line mutes for today and undoes it', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard telegram', NO_RULES)
  const alerts = [1, 2, 3, 4, 5].map((number) =>
    alertOf(accountId, today, number, { rule: 'R13a', level: 2, subject: '', step: number, measured: { secured_minor: 61_200, lock_level_minor: 100_000, open_positions: 1 } }))
  const [first, ...rest] = alerts as [AlertEvent, ...AlertEvent[]]
  const side: TelegramSide = {
    telegram: [{ alert_id: first.id, state: 'sent', attempts: 1, next_at: null, error: null, updated_at: first.occurred_at }],
    telegram_skips: rest.map((alert) => ({ alert_id: alert.id, reason: 'repeat' as const, skipped_at: alert.occurred_at })),
    muted_today: [],
  }
  const presses: string[] = []
  await page.route('**/api/live/alerts/*/mute-today', async (route: Route) => {
    presses.push(`${route.request().method()} ${route.request().url().split('/alerts/')[1] ?? ''}`)
    side.muted_today = route.request().method() === 'PUT' ? [{ broker_day: first.broker_day, rule: 'R13a', subject: '' }] : []
    await route.fulfill({ json: { muted_today: side.muted_today } })
  })
  await answerAlerts(page, alerts, watching(accountId, today), [], side)
  await openDayOf(page, accountId, today)

  const summary = page.locator('[data-alert-run="R13a"] summary')
  await expect(summary).toHaveAttribute('title', '4 messages not sent to Telegram')
  await expect(summary).toHaveAttribute('data-telegram-not-sent', '4')

  const toggle = summary.locator('[data-mute-today]')
  const speaker = toggle.locator('button[data-voice="mute_today"]')
  // On: the sounding speaker, named for what it voices — and no words on the line.
  await expect(toggle).toHaveAttribute('data-mute-today', 'off')
  await expect(speaker).toHaveAttribute('aria-pressed', 'true')
  await expect(speaker).toHaveAttribute('aria-label', 'This alert’s voice')
  await expect(speaker).toHaveAttribute('data-icon', 'volume2')
  await expect(toggle).toHaveText('')
  // Its 14-px glyph whole inside the line's own height: the box has no baseline, so its cell is centred.
  const line = await summary.boundingBox()
  const glyph = await speaker.locator('svg').boundingBox()
  if (line === null || glyph === null) throw new Error('the summary and its speaker are drawn')
  expect(glyph.y).toBeGreaterThanOrEqual(line.y)
  expect(glyph.y + glyph.height).toBeLessThanOrEqual(line.y + line.height)
  await speaker.hover()
  await expect(page.locator('[data-tooltip]').filter({ hasText: 'On — press to silence it everywhere until the broker day ends; its rule still holds.' }).first()).toBeVisible()
  await speaker.click()
  // Silenced: the crossed speaker, not pressed, the same name; its tooltip says how to hear it again.
  await expect(toggle).toHaveAttribute('data-mute-today', 'on')
  await expect(speaker).toHaveAttribute('aria-pressed', 'false')
  await expect(speaker).toHaveAttribute('data-icon', 'volumeX')
  await expect(speaker).toHaveAttribute('aria-label', 'This alert’s voice')
  // A press closes a tooltip until the pointer comes back (Radix): away, and onto it again.
  await page.mouse.move(0, 0)
  await speaker.hover()
  await expect(page.locator('[data-tooltip]').filter({ hasText: 'Silent until the broker day ends — press to hear it again.' }).first()).toBeVisible()
  // The press acted for the line, and did not open the run.
  await expect(page.locator('[data-alert-run="R13a"] [data-alert]').first()).toBeHidden()
  expect(presses).toEqual([`PUT ${first.id}/mute-today`])

  await speaker.click()
  await expect(toggle).toHaveAttribute('data-mute-today', 'off')
  await expect(speaker).toHaveAttribute('aria-pressed', 'true')
  await expect(speaker).toHaveAttribute('data-icon', 'volume2')
  await expect(page.locator('[data-alert-run="R13a"] [data-alert]').first()).toBeHidden()
  expect(presses).toEqual([`PUT ${first.id}/mute-today`, `DELETE ${first.id}/mute-today`])
  await expect(page.locator('[data-alert-strip] [data-alert]')).toHaveCount(5)
})

/** A line that never reached Telegram — its level not chosen, or no Telegram — offers no mute. */
test('a line that never reached Telegram has no mute button', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard no telegram', NO_RULES)
  await answerAlerts(page, theAlerts(accountId, today), watching(accountId, today))
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-alert-strip] [data-alert]')).toHaveCount(4)
  await expect(page.locator('[data-mute-today]')).toHaveCount(0)
})

/**
 * **The accordion** (FIELD-2 item 1, D-630): folded by default to one line of counts by level, today's level 3 under it
 * and nothing else — a new one appearing on the guard's beat with no press — and a past day's level 3 folded with the rest.
 */
test('folded by default: the counts by level, and today’s level-3 alerts in sight — a new one without opening', { tag: '@folded' }, async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard folded', NO_RULES)
  const alerts = theAlerts(accountId, today)
  await answerAlerts(page, alerts, watching(accountId, today))
  await openDayOf(page, accountId, today)

  const strip = page.locator('[data-alert-strip]')
  // The alerts' own fold — the strip also holds «مکث»'s menu press, expandable too (PAUSE-1, D-1122).
  const header = strip.locator('[data-alert-fold] > [aria-expanded]')
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await expect(strip.locator('[data-alert-summary]')).toHaveText('4 alerts · Level 3: 1 · Level 2: 2 · Level 1: 1')
  await expect(strip.locator('[data-alert]')).toHaveText(['12:14R2XAUUSD 0.10 lot was opened after the daily limit was reached.'])
  // The guard's own line is above the fold, never in it — its faint line, since GUARD-BOX-1 (D-1141).
  await expect(strip.locator('[data-strip-row="guard"] [data-guard-line][data-guard-word="watching"]')).toBeVisible()

  alerts.push(alertOf(accountId, today, 5, { rule: 'R2', level: 3, subject: 'POSITION:386900002', measured: { symbol: 'XAUUSD', volume_lots_hundredths: 20 } }))
  alerts.push(alertOf(accountId, today, 6, {}))
  await expect(strip.locator('[data-alert]')).toHaveCount(2, { timeout: 12_000 })
  await expect(strip.locator('[data-alert]').last()).toHaveText('12:15R2XAUUSD 0.20 lot was opened after the daily limit was reached.')
  await expect(strip.locator('[data-alert-summary]')).toHaveText('6 alerts · Level 3: 2 · Level 2: 3 · Level 1: 1')
  await expect(header).toHaveAttribute('aria-expanded', 'false')

  // A past day is a record: its level 3 folds with the rest.
  await openDayOf(page, accountId, yesterday)
  await expect(strip.locator('[data-alert-summary]')).toHaveText('6 alerts · Level 3: 2 · Level 2: 3 · Level 1: 1')
  await expect(strip.locator('[data-alert]')).toHaveCount(0)
})

test('opened, the whole day shows — and stays open, or folded, across a reload', { tag: '@folded' }, async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard fold kept', NO_RULES)
  await answerAlerts(page, theAlerts(accountId, today), watching(accountId, today))
  await openDayOf(page, accountId, today)

  const header = page.locator('[data-alert-strip] [data-alert-fold] > [aria-expanded]') // the alerts' fold, not «مکث»'s menu press
  const rows = page.locator('[data-alert-strip] [data-alert]')
  await expect(rows).toHaveCount(1)
  await header.click()
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  // The day's order, level 3 in its own place and not twice.
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(3)).toHaveAttribute('data-alert-level', '3')

  await page.reload()
  await expect(header).toHaveAttribute('aria-expanded', 'true')
  await expect(rows).toHaveCount(4)
  await header.click()
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await page.reload()
  await expect(header).toHaveAttribute('aria-expanded', 'false')
  await expect(rows).toHaveCount(1)
})

/**
 * «R13a ×5» at level 3, the gate holding four back: folded, the run is still one line in sight, and its mute works —
 * and since UX-8 B1 (D-981) one silence quiets it everywhere: muted, the run leaves the folded strip, and the list,
 * opened, still holds all five, drawn quiet, its toggle saying so (the way back is where it was).
 */
test('a level-3 run stays one line while folded, and its line mutes for today', { tag: '@folded' }, async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard folded run', NO_RULES)
  const alerts = [1, 2, 3, 4, 5].map((number) =>
    alertOf(accountId, today, number, { rule: 'R13a', level: 3, subject: '', step: number, measured: { secured_minor: 61_200, lock_level_minor: 100_000, open_positions: 1 } }))
  alerts.push(alertOf(accountId, today, 6, {}))
  const [first, ...rest] = alerts as [AlertEvent, ...AlertEvent[]]
  const side: TelegramSide = {
    telegram: [{ alert_id: first.id, state: 'sent', attempts: 1, next_at: null, error: null, updated_at: first.occurred_at }],
    telegram_skips: rest.slice(0, 4).map((alert) => ({ alert_id: alert.id, reason: 'repeat' as const, skipped_at: alert.occurred_at })),
    muted_today: [],
  }
  await page.route('**/api/live/alerts/*/mute-today', async (route: Route) => {
    side.muted_today = route.request().method() === 'PUT' ? [{ broker_day: first.broker_day, rule: 'R13a', subject: '' }] : []
    await route.fulfill({ json: { muted_today: side.muted_today } })
  })
  await answerAlerts(page, alerts, watching(accountId, today), [], side)
  await openDayOf(page, accountId, today)

  const strip = page.locator('[data-alert-strip]')
  await expect(strip.locator('[data-alert-summary]')).toHaveText('6 alerts · Level 3: 5 · Level 2: 1')
  const run = strip.locator('[data-alert-run="R13a"]')
  await expect(run).toHaveAttribute('data-alert-run-count', '5')
  await expect(run.locator('summary')).toHaveAttribute('title', '4 messages not sent to Telegram')
  // The level-2 R3 is folded away.
  await expect(strip.locator('[data-alert]').filter({ hasText: 'R3' })).toHaveCount(0)

  const toggle = run.locator('summary [data-mute-today]')
  await toggle.locator('button[data-voice="mute_today"]').click()
  // Silenced, it no longer holds the folded strip's sight; the day's count still says it happened.
  await expect(run).toHaveCount(0)
  await expect(strip.locator('[data-alert-summary]')).toHaveText('6 alerts · Level 3: 5 · Level 2: 1')

  await strip.locator('[data-alert-fold] > [aria-expanded]').click() // the alerts' fold, not «مکث»'s menu press
  await expect(strip.locator('[data-alert-fold]')).toHaveAttribute('data-alert-fold', 'open')
  await expect(toggle).toHaveAttribute('data-mute-today', 'on')
  await expect(toggle.locator('button[data-voice="mute_today"]')).toHaveAttribute('aria-pressed', 'false')
  await expect(toggle.locator('button[data-voice="mute_today"]')).toHaveAttribute('data-icon', 'volumeX')
  await run.locator('summary').click()
  await expect(run.locator('[data-alert]')).toHaveCount(5)
  await expect(run.locator('[data-alert][data-alert-silenced]')).toHaveCount(5)
  await expect(run.locator('[data-alert]').last()).toBeVisible()
  // The level-2 R3 he did not silence is drawn as before.
  await expect(strip.locator('[data-alert="R3"]:not([data-alert-silenced])')).toHaveCount(1)
})

test.describe('in Farsi', () => {
  test.use({ storageState: FARSI })

  test('the strip reads in Farsi, its figures Latin and in order', async ({ page }) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Guard fa', NO_RULES)
    await answerAlerts(page, theAlerts(accountId, today).slice(0, 2), watching(accountId, today))
    await openDayOf(page, accountId, today)

    const strip = page.locator('[data-alert-strip]')
    // GUARD-BOX-1 (D-1141; §160 row 18, approved 2026-12-04): the faint line, its time Latin and isolated.
    await expect(guardLine(page)).toHaveText('زیر نظر 12:30')
    await expect(guardLine(page).locator('bdi')).toHaveText(['12:30'])
    await expect((await guardNow(page)).locator('[data-guard="watching"]')).toContainText('نگهبان ریسک متاتریدر را زیر نظر دارد')
    const rows = strip.locator('[data-alert]')
    await expect(rows.nth(0)).toContainText('سقف ضرر روزانهٔ شما')
    await expect(rows.nth(0).locator('bdi')).toHaveText(['50%', '100.50 USD', '201.00 USD'])
    await expect(rows.nth(1)).toContainText('حد ضرر ندارد')
    await expect(rows.nth(1).locator('bdi')).toHaveText(['XAUUSD', '2 دقیقه'])
  })

  test('the budget line reads in Farsi with his words, its figures Latin and in order', async ({ page }) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Guard budget fa', NO_RULES)
    await answerAlerts(page, [], withBudget(watching(accountId, today, 'never'), BUDGET, ['R16']))
    await openDayOf(page, accountId, today)

    // GUARD-BOX-1 (D-1141; §160 rows 5 and 9, approved 2026-12-04): the risk left as a pair, its figures Latin and
    // isolated; §42's sentence, his words, is its tooltip — each figure isolated there too, with the attribute's marks.
    const now = await guardNow(page)
    const line = now.locator('[data-budget]')
    await expect(line).toHaveText('ریسک باقی‌مانده 1,504.00 از 2,000.00 USD')
    await expect(line.locator('bdi')).toHaveText(['1,504.00', '2,000.00 USD'])
    await expect(line).toHaveAttribute('title', 'سقف ریسک روزانه ⁦2,000.00 USD⁩ · ریسک مصرف‌شده ⁦496.00 USD⁩ · باقی‌مانده ⁦1,504.00 USD⁩.')
    const lock = now.locator('[data-guard-small="lock"]')
    await expect(lock).toContainText('حفظ سود از')
    await expect(lock.locator('bdi')).toHaveText(['+2,000.00 USD'])
    await expect(now.locator('[data-phone="never"]')).toContainText('نوتیفیکیشن ویندوز')
    // §41's follow-up (5L-B2): the first is the phone's, and says so.
    await expect(now.locator('[data-phone="never"]')).toContainText('این حساب نوتیفیکیشن تلفن ندارد')
    // §42's fifth answer: «بدون ثبت‌کننده», its reason clause dropped.
    const connectorOnly = now.locator('[data-guard-small="connector-only"]')
    await expect(connectorOnly).toContainText('بدون ثبت‌کننده:')
    await expect(connectorOnly.locator('bdi')).toHaveText(['R16'])
  })
})
