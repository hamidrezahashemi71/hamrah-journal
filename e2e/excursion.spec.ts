import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A closed `#trade`'s outcome line says how far it went for him and against him, and how much of it he kept**
 * (EXIT-PRICE part 2, D-476).
 *
 * **What is stubbed and what is real** — `exit-price.spec.ts`'s arrangement. The cards are real rows written through
 * the app's create route. What only a sync writes cannot be written that way (the run has no connector, D-241): a
 * result's link to its trade, and the trade's four excursion columns, which the create route refuses (D-475). So the
 * **day read** is answered by the real server and then given those values in the browser. That a sync reads and
 * writes the four is `excursion-pass.integration.test.ts`'s; that they are derived rightly is `excursion.test.ts`'s.
 * What this proves is the screen.
 *
 * "Trade Alpha" is the suite's gold long from 4394.12 with its stop when set at 4389.41 — 4.71 away. It reached
 * 4402.60 (+8.48 → 848 ÷ 471 = 1.80R), dipped to 4391.30 (−2.82 → 282 ÷ 471 = 0.60R), and was closed at 4397.94 on
 * average: +3.82 of the 8.48, 45%. "Trade Bravo" is the same trade with no stop when set: the same moves, as prices.
 * "Trade Charlie" never went his way. "Trade Delta" holds no reading.
 */

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const rowOf = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })
const READ = { mfe_price_scaled: 440_260, mae_price_scaled: 439_130, avg_exit_price_scaled: 439_794, excursion_timeframe: 'M1' } as const

test('a closed trade shows MFE and MAE in R, the exit efficiency, and prices where there is no R', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Excursion', NO_RULES)
  const position = { ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE' as const, entry_price_scaled: 439_412, target_price_scaled: 440_354 }
  const noStop = { ...position, stop_price_scaled: null, risk_pct_bp: null, risk_input_mode: null }
  const alpha = await postCard(page, { ...position, body: 'Trade Alpha', mt5_broker_time: `${today}T10:00:00` })
  const bravo = await postCard(page, { ...noStop, body: 'Trade Bravo', mt5_broker_time: `${today}T10:05:00` })
  const charlie = await postCard(page, { ...position, body: 'Trade Charlie', mt5_broker_time: `${today}T10:10:00` })
  const delta = await postCard(page, { ...position, body: 'Trade Delta', mt5_broker_time: `${today}T10:15:00` })
  const closes = new Map<string, string>()
  for (const [index, trade] of [alpha, bravo, charlie, delta].entries()) {
    const close = await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, body: `Close ${String(index)}`, profit_minor: 100, loss_minor: 0, mt5_broker_time: `${today}T12:00:0${String(index)}` })
    closes.set(close.id, trade.id)
  }

  const read: Record<string, Partial<Card>> = {
    [alpha.id]: READ,
    [bravo.id]: READ,
    // Stopped out without ever being in profit: its own entry is the best it saw.
    [charlie.id]: { mfe_price_scaled: 439_412, mae_price_scaled: 438_941, avg_exit_price_scaled: 438_941, excursion_timeframe: 'M1' },
  }
  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[] }
    const cards = day.cards.map((card): Card => {
      const settles = closes.get(card.id)
      if (settles !== undefined) return { ...card, settles_card_id: settles, mt5_ticket: `DEAL:${String(900_000_000 + card.sort_index)}` }
      return card.id in read ? { ...card, mt5_ticket: `DEAL:${String(800_000_000 + card.sort_index)}`, ...read[card.id] } : card
    })
    const settlements = Object.fromEntries([alpha, bravo, charlie, delta].map((trade) => [trade.id, cards.filter((card) => card.settles_card_id === trade.id)]))
    await route.fulfill({ response, json: { ...day, cards, settlements } })
  })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)

  const outcome = (name: string): Locator => rowOf(page, name).locator('[data-outcome="closed"]')
  await expect(outcome('Trade Alpha').locator('[data-outcome-mfe]')).toHaveText('MFE +1.80R')
  await expect(outcome('Trade Alpha').locator('[data-outcome-mae]')).toHaveText('MAE −0.60R')
  await expect(outcome('Trade Alpha').locator('[data-outcome-efficiency]')).toHaveText('exit efficiency 45%')
  await expect(outcome('Trade Alpha').locator('[data-outcome-mfe]')).toHaveAttribute('title', 'M1')
  // The net and the R the line already showed are where they were, and are not these: +1.00 of a 9.42 risk.
  await expect(outcome('Trade Alpha').locator('[data-outcome-net]')).toHaveText('Net +1.00 USD')
  await expect(outcome('Trade Alpha').locator('[data-outcome-r]')).toHaveText('+0.11R')

  // No stop when set: no R to give, so the two are the price moves themselves — and the efficiency needs no stop.
  await expect(outcome('Trade Bravo').locator('[data-outcome-mfe]')).toHaveText('MFE +8.48')
  await expect(outcome('Trade Bravo').locator('[data-outcome-mae]')).toHaveText('MAE −2.82')
  await expect(outcome('Trade Bravo').locator('[data-outcome-efficiency]')).toHaveText('exit efficiency 45%')

  // Never in his favour: a move of nothing is unsigned, a full stop is −1.00R, and no efficiency is claimed.
  await expect(outcome('Trade Charlie').locator('[data-outcome-mfe]')).toHaveText('MFE 0.00R')
  await expect(outcome('Trade Charlie').locator('[data-outcome-mae]')).toHaveText('MAE −1.00R')
  await expect(outcome('Trade Charlie').locator('[data-outcome-efficiency]')).toHaveCount(0)

  // No reading: the line is there, and none of the three is — absent, never a zero.
  await expect(outcome('Trade Delta').locator('[data-outcome-net]')).toBeVisible()
  await expect(outcome('Trade Delta').locator('[data-outcome-mfe], [data-outcome-mae], [data-outcome-efficiency]')).toHaveCount(0)
})
