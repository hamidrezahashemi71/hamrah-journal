import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { dialogClosed, unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A `#trade` says how it ended, and shows its labelled stops** (UX-2, D-382; the 23C-2 lines, D-375) — on the
 * card, and the outcome again in its edit form.
 *
 * **What is stubbed and what is real, said plainly.** The trade and its two `#result` cards are real rows, written
 * through the app's own create route. Two things only a day sync writes cannot be written that way, and the run has
 * no connector to sync from (D-241): a result's link to its trade (`settles_card_id`, refused by the create route,
 * D-334) and a trade's six stop columns (D-375). So the **day read** is answered by the real server and then given
 * those values in the browser — the link, the `settlements` the server would have answered for it, and the stops.
 * That the server's read returns the settling cards (another day's too, never a deleted one) is
 * `trade-settlements.integration.test.ts`'s, against the real route; that a sync writes the stops is
 * `day-sync-stops.integration.test.ts`'s. What this proves is the screen.
 *
 * The position is the suite's gold long, 0.02 from 4394.12 with the stop when set at 4389.41: a risk of 9.42.
 * Closed in two parts, +10.00 and −5.29: a net of +4.71, which is +0.50R.
 */

type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const rowOf = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })

/** One settled trade ("Trade Alpha") and one nothing settles ("Trade Bravo"), on today's tab, every card open. */
async function aSettledTrade(page: Page, name: string): Promise<void> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const position = { ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE' as const, entry_price_scaled: 439_412, target_price_scaled: 440_354 }
  const settled = await postCard(page, { ...position, body: 'Trade Alpha', mt5_broker_time: `${today}T10:00:00` })
  await postCard(page, { ...position, body: 'Trade Bravo' })
  const result = { account_id: accountId, kind: 'RESULT' as const, day: today }
  const first = await postCard(page, { ...result, profit_minor: 1000, loss_minor: 0, mt5_broker_time: `${today}T12:17:03` })
  const second = await postCard(page, { ...result, profit_minor: 0, loss_minor: 529, mt5_broker_time: `${today}T12:40:10` })
  const closes = [first.id, second.id]

  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[]; settlements: Record<string, Card[]> }
    expect(day.settlements, 'the real read answers the key, empty until a sync links a result').toEqual({})
    const cards = day.cards.map((card): Card => {
      if (closes.includes(card.id)) return { ...card, settles_card_id: settled.id }
      if (card.id !== settled.id) return card
      return {
        ...card, stop_source: 'RECORDER', stop_set_broker_time: `${today}T10:01:53`,
        startup_stop_scaled: 439_000, startup_target_scaled: null, close_stop_scaled: 439_100, close_target_scaled: 440_354,
      }
    })
    const settling = closes.flatMap((id) => cards.filter((card) => card.id === id))
    await route.fulfill({ response, json: { ...day, cards, settlements: { [settled.id]: settling } } })
  })

  await openDayOf(page, accountId, today)
  await unfoldAll(page)
}

test('a settled trade shows when it closed, its net, its R and the stop at close; an unsettled one says it is open', async ({ page }) => {
  await aSettledTrade(page, 'Outcome en')

  const outcome = rowOf(page, 'Trade Alpha').locator('[data-outcome]')
  await expect(outcome).toHaveAttribute('data-outcome', 'closed')
  await expect(outcome).toContainText('Outcome')
  await expect(outcome.locator('[data-outcome-close]')).toHaveText(['12:17:03', '12:40:10'])
  await expect(outcome.locator('[data-outcome-net]')).toHaveText('Net +4.71 USD')
  await expect(outcome.locator('[data-outcome-r]')).toHaveText('+0.50R')
  await expect(outcome.locator('[data-outcome-stop]')).toHaveText('Stop at close 4391.00')

  const open = rowOf(page, 'Trade Bravo').locator('[data-outcome]')
  await expect(open).toHaveAttribute('data-outcome', 'open')
  await expect(open).toHaveText('Outcomeopen, or not synced yet')
})

/**
 * **A #result names the #trade it closed, goes to it, and the pointer on either outlines the other** (UX-8 B4, D-980) —
 * the DOM half the static-markup test cannot reach: the list's hover handlers and `useGoToCard` through its scope.
 * Trade Alpha is closed in two parts, so the pointer on it outlines both results; Trade Bravo is no one's pair.
 */
test('a result names its trade and goes to it; the pointer on either outlines the other, and nothing moves', async ({ page }) => {
  await aSettledTrade(page, 'Pair en')
  const alpha = rowOf(page, 'Trade Alpha')
  const alphaId = (await alpha.getAttribute('data-card-id')) ?? ''
  const results = page.locator('ol > li').filter({ has: page.locator(`[data-settled-link="${alphaId}"]`) })
  await expect(results).toHaveCount(2)
  await expect(results.first().locator('[data-settled-link]')).toHaveText(/^From the trade of \d\d:\d\dGo to the trade$/)
  const order = await page.locator('ol > li').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-card-id')))

  await results.first().locator('[data-settled-link] span').hover()
  await expect(alpha).toHaveAttribute('data-pair', '')
  await expect(rowOf(page, 'Trade Bravo')).not.toHaveAttribute('data-pair')
  await alpha.locator('[data-prose]').hover()
  await expect(results.nth(0)).toHaveAttribute('data-pair', '')
  await expect(results.nth(1)).toHaveAttribute('data-pair', '')
  await expect(alpha).not.toHaveAttribute('data-pair')

  // Folded, the trade is still reached: the press unfolds it.
  await alpha.getByRole('button', { name: 'Fold card' }).click()
  await expect(alpha.getByRole('button', { name: 'Unfold card' })).toBeVisible()
  await results.last().getByRole('button', { name: 'Go to the trade' }).click()
  await expect(alpha.getByRole('button', { name: 'Fold card' })).toBeVisible()
  await expect(alpha).toBeInViewport()
  expect(await page.locator('ol > li').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-card-id'))), 'no row moved').toEqual(order)
})

/**
 * **A #plan and the #trade recorded from it name each other** (UX-9 4d, D-1012) — B4's line, press and pair, both ways.
 * Both are real rows: the trade is created from the plan through the create route's own `from_plan_card_id`, as
 * «ثبت معامله» writes it — nothing is stubbed.
 */
test('a plan names the trade recorded from it and the trade its plan; each goes to the other, the pointer outlines the pair', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Plan pair en', NO_RULES)
  const plan = await postCard(page, { ...goldPlan(accountId, today, 438_941, 2), body: 'Plan Charlie' })
  await postCard(page, {
    ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE' as const, entry_price_scaled: 439_412, target_price_scaled: 440_354,
    from_plan_card_id: plan.id, body: 'Trade Charlie',
  })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const planRow = rowOf(page, 'Plan Charlie')
  const tradeRow = rowOf(page, 'Trade Charlie')
  await expect(planRow.locator('[data-plan-link]')).toHaveText(/^Filled: the trade of \d\d:\d\dGo to the trade$/)
  await expect(tradeRow.locator('[data-plan-link]')).toHaveText(/^From the plan of \d\d:\d\dGo to the plan$/)
  const order = await page.locator('ol > li').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-card-id')))

  await tradeRow.locator('[data-prose]').hover()
  await expect(planRow).toHaveAttribute('data-pair', '')
  await planRow.locator('[data-prose]').hover()
  await expect(tradeRow).toHaveAttribute('data-pair', '')
  await expect(planRow).not.toHaveAttribute('data-pair')

  // Folded, the plan is still reached from its trade: the press unfolds it.
  await planRow.getByRole('button', { name: 'Fold card' }).click()
  await expect(planRow.getByRole('button', { name: 'Unfold card' })).toBeVisible()
  await tradeRow.getByRole('button', { name: 'Go to the plan' }).click()
  await expect(planRow.getByRole('button', { name: 'Fold card' })).toBeVisible()
  await expect(planRow).toBeInViewport()
  expect(await page.locator('ol > li').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-card-id'))), 'no row moved').toEqual(order)
})

/**
 * **A filled plan wears its outcome** (UX-11 item 17, D-1065): its trade closed whole in profit, the plan's row takes the
 * profit ground and its line says the net — law 1, the words beside the colour. Real rows; the day read is given only
 * what a sync writes, as above: the result's link to the trade and the `settlements` for it.
 */
test('a plan whose trade closed in profit wears the profit ground, and its line says the net', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Plan ground en', NO_RULES)
  const plan = await postCard(page, { ...goldPlan(accountId, today, 438_941, 2), body: 'Plan Delta' })
  const trade = await postCard(page, {
    ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE' as const, entry_price_scaled: 439_412, target_price_scaled: 440_354,
    from_plan_card_id: plan.id, body: 'Trade Delta',
  })
  const result = await postCard(page, { account_id: accountId, kind: 'RESULT' as const, day: today, profit_minor: 1000, loss_minor: 0, mt5_broker_time: `${today}T12:17:03` })
  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[]; settlements: Record<string, Card[]> }
    const cards = day.cards.map((card): Card => (card.id === result.id ? { ...card, settles_card_id: trade.id } : card))
    await route.fulfill({ response, json: { ...day, cards, settlements: { [trade.id]: cards.filter((card) => card.id === result.id) } } })
  })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)

  await expect(rowOf(page, 'Trade Delta').locator('[data-outcome-net]')).toHaveText('Net +10.00 USD')
  const planRow = rowOf(page, 'Plan Delta')
  await expect(planRow.locator('article')).toHaveAttribute('data-ground', 'profit')
  await expect(planRow.locator('[data-plan-net]')).toHaveText(/^\s*· \+10\.00 USD$/)
  const ground = await planRow.locator('article').evaluate((row) => getComputedStyle(row).backgroundColor)
  expect(ground, 'the ground is painted, not transparent').not.toBe('rgba(0, 0, 0, 0)')
})

test("the trade's three labelled stop lines are on the card", async ({ page }) => {
  await aSettledTrade(page, 'Stop lines')

  const lines = rowOf(page, 'Trade Alpha').locator('[data-stop-lines]')
  await expect(lines).toBeVisible()
  const whenSet = lines.locator('[data-stop-line="when-set"]')
  await expect(whenSet).toContainText('Stop when set')
  await expect(whenSet).toContainText('4389.41')
  await expect(whenSet).toContainText('from the recorder')
  await expect(whenSet).toContainText('1 min 53 s without a stop')
  await expect(lines.locator('[data-stop-line="startup"]')).toHaveText('Seen at startupSL 4390.00')
  const atClose = lines.locator('[data-stop-line="close"]')
  // Each value named whole on the close line (§72 Q3, D-610).
  await expect(atClose).toContainText('Stop at close 4391.00·Target at close 4403.54')
  await expect(atClose).toContainText('may differ from the stop when set')

  // A trade no sync has filled draws no stop line at all.
  await expect(rowOf(page, 'Trade Bravo').locator('[data-stop-lines]')).toHaveCount(0)
})

test('the edit form carries the same outcome, read-only', async ({ page }) => {
  await aSettledTrade(page, 'Outcome form')

  await rowOf(page, 'Trade Alpha').getByRole('button', { name: 'Edit' }).click()
  const outcome = page.getByRole('dialog').locator('[data-outcome]')
  await expect(outcome).toHaveAttribute('data-outcome', 'closed')
  await expect(outcome.locator('[data-outcome-close]')).toHaveText(['12:17:03', '12:40:10'])
  await expect(outcome.locator('[data-outcome-net]')).toHaveText('Net +4.71 USD')
  await expect(outcome.locator('[data-outcome-r]')).toHaveText('+0.50R')
  await expect(outcome.locator('input, textarea, button, select')).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  await rowOf(page, 'Trade Bravo').getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByRole('dialog').locator('[data-outcome]')).toHaveAttribute('data-outcome', 'open')
})

test.describe('in Farsi', () => {
  test.use({ storageState: FARSI })

  test('the outcome line reads in Farsi, its figures Latin and in order', async ({ page }) => {
    await aSettledTrade(page, 'Outcome fa')

    const outcome = rowOf(page, 'Trade Alpha').locator('[data-outcome]')
    await expect(outcome).toContainText('جمع‌بندی معامله')
    await expect(outcome.locator('[data-outcome-close]')).toHaveText(['12:17:03', '12:40:10'])
    await expect(outcome.locator('[data-outcome-net]')).toHaveText('خالص کل معامله +4.71 USD')
    await expect(outcome.locator('[data-outcome-r]')).toHaveText('+0.50R')
    await expect(outcome.locator('[data-outcome-stop]')).toContainText('4391.00')
    await expect(rowOf(page, 'Trade Bravo').locator('[data-outcome]')).toHaveText(/باز است، یا هنوز همگام نشده/)
  })
})
