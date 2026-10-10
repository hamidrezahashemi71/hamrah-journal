import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import type { AlertEvent } from '../shared/schemas/alert-event.ts'
import type { AlertPush } from '../shared/schemas/alert-push.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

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
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }] }] }
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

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
  alertOf(accountId, day, 4, { rule: 'R2', level: 3, subject: 'POSITION:386900001', measured: { symbol: 'XAUUSD', volume_lots_hundredths: 10, seconds_after_limit: 60 } }),
]

async function answerAlerts(page: Page, alerts: AlertEvent[], guard: GuardStatus, pushes: AlertPush[] = []): Promise<{ asked: () => number }> {
  let asked = 0
  await page.route('**/api/live/accounts/*/alerts*', async (route: Route) => {
    asked += 1
    await route.fulfill({ json: { alerts, pushes, guard } })
  })
  return { asked: () => asked }
}

const watching = (accountId: string, day: string, reader: 'answering' | 'silent' | 'never' = 'answering'): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day,
  unavailable: [], unpriced: [], day_pnl_minor: -10_050, balance_at_day_start_minor: 1_005_000, reader,
})

const pushOf = (alert: AlertEvent, state: AlertPush['state'], error_code: number | null = null): AlertPush => ({
  alert_id: alert.id, state, line_id: state === 'pending' || error_code === -3 ? null : '0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20', error_code, updated_at: alert.occurred_at,
})

test('with no guard running and no alerts, the day view shows nothing and asks once', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard off', NO_RULES)
  const reads: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/live/')) reads.push(request.url())
  })
  await openDayOf(page, accountId, today)
  await expect.poll(() => reads.length).toBeGreaterThan(0)
  const settled = reads.length
  await expect(page.locator('[data-alert-strip]')).toHaveCount(0)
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
  await expect(strip.locator('[data-guard="watching"]')).toHaveText('Live guard is watching MetaTrader — last checked 12:30.')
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
  // The recorder is answering, so nothing is said about the account as a whole.
  await expect(page.locator('[data-phone]')).toHaveCount(0)
})

/** FeneCup: expert advisors are forbidden, so no alert can reach his phone — said once, not under every alert. */
test('an account with no recorder says once that it has no phone alerts, and marks no alert', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard no recorder', NO_RULES)
  const alerts = theAlerts(accountId, today).slice(1, 2)
  await answerAlerts(page, alerts, watching(accountId, today, 'never'), alerts.map((alert) => pushOf(alert, 'unsent', -3)))
  await openDayOf(page, accountId, today)

  await expect(page.locator('[data-phone="never"]')).toHaveText('No phone alerts on this account: no recorder runs in its MetaTrader. Alerts show here and as a Windows notification.')
  await expect(page.locator('[data-guard="watching"]')).toHaveCount(1)
  await expect(page.locator('[data-push]')).toHaveCount(0)

  await page.unroute('**/api/live/accounts/*/alerts*')
  await answerAlerts(page, [], watching(accountId, today, 'silent'))
  await page.reload()
  await expect(page.locator('[data-phone="silent"]')).toHaveText('Phone alerts are not going out: the recorder in MetaTrader has stopped answering.')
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

test('a silent guard says why: MetaTrader is not running, or is on an account the journal does not know', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard waiting', NO_RULES)
  await answerAlerts(page, [], { state: 'absent', reason: 'terminal' })
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-guard="absent"]')).toHaveText('Live guard is waiting: MetaTrader is not running.')

  await page.unroute('**/api/live/accounts/*/alerts*')
  await answerAlerts(page, [], { state: 'unbound', login: 96_938 })
  await page.reload()
  await expect(page.locator('[data-guard="unbound"]')).toHaveText('Live guard is idle: MetaTrader is on account 96938, which no journal account is linked to.')
})

test('a past day keeps its alerts as a record, with nothing said about now', async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Guard record', NO_RULES)
  await answerAlerts(page, theAlerts(accountId, yesterday).slice(1, 2), watching(accountId, today))
  await openDayOf(page, accountId, yesterday)
  await expect(page.locator('[data-alert]')).toHaveText(['12:12R3XAUUSD has had no stop for 2 min.'])
  await expect(page.locator('[data-guard]')).toHaveCount(0)
})

test.describe('in Farsi', () => {
  test.use({ storageState: FARSI })

  test('the strip reads in Farsi, its figures Latin and in order', async ({ page }) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Guard fa', NO_RULES)
    await answerAlerts(page, theAlerts(accountId, today).slice(0, 2), watching(accountId, today))
    await openDayOf(page, accountId, today)

    const strip = page.locator('[data-alert-strip]')
    await expect(strip.locator('[data-guard="watching"]')).toContainText('نگهبان ریسک متاتریدر را زیر نظر دارد')
    const rows = strip.locator('[data-alert]')
    await expect(rows.nth(0)).toContainText('سقف ضرر روزانهٔ شما')
    await expect(rows.nth(0).locator('bdi')).toHaveText(['50%', '100.50 USD', '201.00 USD'])
    await expect(rows.nth(1)).toContainText('حد ضرر ندارد')
    await expect(rows.nth(1).locator('bdi')).toHaveText(['XAUUSD', '2 دقیقه'])
  })
})
