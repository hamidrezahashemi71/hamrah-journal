import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { REVEALS_STORAGE_KEY } from '../client/features/day-rules/reveals.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'
import { openSettings, saveSettings } from './helpers.ts'

/**
 * **GREEN-2 — the day's rules on screen** (D-662…D-669). The rules are the server's and the shared code's, held by
 * their tests (R29, R6, the gate, the switch's default); this spec holds the screen, **in a browser without the
 * harness's two pins** (`harness-pins.ts`), since the picker opening by itself and the veil are its subject:
 *
 * - Settings → «حساب» → «قوانین روز» saves the three rules, and the account editor's thresholds are left alone.
 * - A mood of his day's end puts the banner on every view and the ✖ Q1 row in the sizing panel, which still sizes; a
 *   calm mood after it changes neither. The strip says «Trade n of max».
 * - With the balance off (a prop account's default), **the balance and today's net appear nowhere in the page** —
 *   text or attribute — until the eye is pressed; the look lasts until a reload, and the day review counts it.
 * - The picker opens by itself on the first open of a day with no mood, and only then; a result that closed a
 *   position asks «How are you now?» under it, and one press answers.
 *
 * Red-proofs, each against this file alone: the result's net rendered under the veil; the banner cleared by a calm
 * mood; the picker opened on every load — each turned a case below red.
 */
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const banner = (page: Page) => page.locator('[data-mood-gate]')

async function setMood(page: Page, accountId: string, day: string, mood: string): Promise<void> {
  const response = await page.request.post(`/api/day-mood/accounts/${accountId}/days/${day}`, { data: { mood, note: '' } })
  expect(response.ok(), await response.text()).toBe(true)
}

/** The guard watching this account, today — what the strip and the sizing panel read (as `sizing-panel.spec.ts`). */
async function answerGuard(page: Page, accountId: string, day: string, trades: Extract<GuardStatus, { state: 'watching' }>['trades']): Promise<void> {
  const guard: GuardStatus = {
    state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day, trades,
    unavailable: [], unpriced: [], scale_differs: [], no_recorder: ['R16'],
    budget: { budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 }, lock: null },
    sizing: { per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} },
    prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 10_000_000, reader: 'never', recorded_at: null, moves_at: null,
    calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  }
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard } }))
}

test('«Day rules» saves the three, and the account editor’s thresholds are left as they were', async ({ page }, testInfo) => {
  const accountId = await accountByApi(page, `Day rules (${testInfo.project.name})`, NO_RULES)
  await openSettings(page, 'account', accountId)
  const form = page.locator('[data-day-rules-form]')
  // A prop account: the balance is off during the day until he says otherwise.
  await expect(form.locator('[data-day-rule="balance"]')).not.toBeChecked()
  await expect(form.locator('[data-end-mood="GREEDY"]')).toBeChecked()
  await expect(form.locator('[data-end-mood="CALM"]')).not.toBeChecked()
  await form.locator('[data-day-rule="maxTrades"]').fill('2')
  await form.locator('[data-end-mood="IMPATIENT"]').uncheck()
  await saveSettings(page, 'account')

  const stored = await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json() as Record<string, unknown>
  expect(stored).toMatchObject({ max_trades_per_day: 2, end_moods: ['GREEDY', 'ANGRY'], balance_intraday: null, no_stop_seconds: 60, budget_bp: 200 })
  await form.locator('[data-day-rule="balance"]').check()
  await saveSettings(page, 'account')
  expect(await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json()).toMatchObject({ balance_intraday: 1 })
})

test('a mood of his day’s end puts the banner on every view, and a calm one after it does not take it away', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Mood gate (${testInfo.project.name})`, NO_RULES)
  await setMood(page, accountId, today, 'CALM')
  await openDayOf(page, accountId, today)
  await expect(banner(page)).toHaveCount(0)

  await setMood(page, accountId, today, 'GREEDY')
  await page.reload()
  await expect(banner(page)).toHaveText('Mood logged: Greedy — per rule Q1 the day is over')
  await expect(banner(page)).toHaveAttribute('role', 'alert')
  await setMood(page, accountId, today, 'CALM')
  // Read afresh after the calm mood — a new load, so the answer is the server's now, not one kept from before it.
  await openSettings(page, 'account', accountId)
  await page.reload()
  await expect(page.locator('[data-day-rules-form]')).toBeVisible()
  await expect(banner(page)).toHaveText('Mood logged: Greedy — per rule Q1 the day is over')
  await page.goto('/#/accounts')
  await expect(banner(page)).toBeVisible()
})

test('the sizing panel shows the ✖ Q1 row and still sizes; the strip says the day’s trades against his most', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Gate row (${testInfo.project.name})`, NO_RULES)
  await answerGuard(page, accountId, today, { n: 0, max: 2 })
  await setMood(page, accountId, today, 'IMPATIENT')
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-trades]')).toHaveText('Trade 0 of 2')

  const panel = page.locator('[data-sizing]')
  await panel.locator('summary').click()
  await expect(panel.locator('[data-sizing-gate="Q1"]')).toHaveText('✖ Q1 — mood Impatient logged; the day is over')
  await panel.locator('[data-sizing-input="symbol"]').selectOption('XAUUSD')
  await panel.locator('[data-sizing-input="entry"]').fill('4150.00')
  await panel.locator('[data-sizing-input="stop"]').fill('4140.00')
  // A warning, never a block: the size is still given beside it (FIELD-1F — a mood has no effect on a size).
  await expect(panel.locator('[data-sizing-answer]')).toContainText('lot')
  await expect(panel.locator('[data-sizing-blocked]')).toHaveCount(0)
})

test('with the balance off, the balance and today’s net are nowhere in the page until the eye is pressed — and the look is counted', async ({ page }, testInfo) => {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, `Veil (${testInfo.project.name})`, NO_RULES)
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: yesterday, profit_minor: 40_000, loss_minor: 0 })
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 12_345, loss_minor: 0 })
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-balance-hidden]')).toBeVisible()
  await expect(page.locator('[data-veiled]').first()).toBeVisible()

  // The whole page — text and attributes alike: neither today's net nor the balance (10,523.45) is anywhere in it.
  const html = (): Promise<string> => page.evaluate(() => document.body.innerHTML)
  for (const figure of ['123.45', '10,523.45', '523.45']) expect(await html()).not.toContain(figure)
  // Today's tab takes no tint and says none.
  await expect(page.getByRole('tab', { selected: true })).not.toHaveAttribute('data-day-net')

  // Yesterday is not today: its net shows (the ruling — past days stay visible), and its tab is the one tinted tab of
  // its strip — read in yesterday's own strip, which holds today's too except on the 1st of a month, when yesterday is
  // last month's and today's strip has no tab for it (seen 2026-11-01, red in both projects).
  await openDayOf(page, accountId, yesterday)
  await expect(page.getByRole('tab', { selected: true })).toHaveAttribute('data-day-net')
  await expect(page.locator('[data-day-net]')).toHaveCount(1)
  await expect(page.getByText('400.00').first()).toBeVisible()

  // The eye: a look for this session, counted for the day.
  await openDayOf(page, accountId, today)
  await page.locator('[data-balance-eye]').click()
  await expect(page.locator('[data-balance-tile]')).toContainText('10,523.45')
  expect(await html()).toContain('123.45')
  // Counted, in this browser — and no longer said in the review: «دفعات دیدن موجودی» left it (UX-6A item 5, D-812).
  const reveals = (): Promise<unknown> => page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? '{}') as unknown, REVEALS_STORAGE_KEY)
  expect(await reveals()).toEqual({ [`${accountId}:${today}`]: 1 })
  await expect(page.locator('[data-review-reveals]')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('[data-balance-hidden]')).toBeVisible()
  expect(await html()).not.toContain('10,523.45')
  expect(await reveals()).toEqual({ [`${accountId}:${today}`]: 1 })
  await expect(page.locator('[data-review-reveals]')).toHaveCount(0)
})

test('the picker opens by itself on the first open of a day with no mood, and not again; a closing result asks under it', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Mood prompts (${testInfo.project.name})`, NO_RULES)
  await openDayOf(page, accountId, today)
  const menu = page.locator('[data-mood-menu]')
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape') // the skip
  await expect(menu).toHaveCount(0)
  await expect(page.locator('header[data-sticky-bar] [data-mood-chip]')).toHaveText('Today’s mood not recorded')
  await page.reload()
  await expect(page.getByRole('button', { name: '#plan' })).toBeEnabled()
  await expect(menu).toHaveCount(0)

  // A result that closed the position — its volume not known, so the whole — asks; one press answers.
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 0, loss_minor: 5_000 })
  await page.reload()
  const asking = page.locator('[data-mood-after="asking"]')
  await expect(asking).toContainText('How are you now?')
  await asking.locator('[data-mood-after-choice="ANGRY"]').click()
  await expect(page.locator('[data-mood-after="answered"]')).toHaveAttribute('data-day-mood', 'ANGRY')
  // The answer is a day's mood like the header's — one of his day's end, so the banner follows.
  await expect(banner(page)).toHaveText('Mood logged: Angry — per rule Q1 the day is over')
})
