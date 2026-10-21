import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { ClosedParts } from '../shared/closed-part.ts'
import type { ExitSlippages } from '../shared/exit-slippage.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { dialogClosed, unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A `#result` shows what it was filled at, and a stop or target fill shows its slippage — on the result's own card
 * and, one entry per close, in its `#trade`'s outcome line** (EXIT-PRICE part 1, D-462).
 *
 * **What is stubbed and what is real, said plainly** — `trade-outcome.spec.ts`'s arrangement, one step further. The
 * cards are real rows written through the app's create route. What only a day sync writes cannot be written that way
 * (the run has no connector, D-241): a result's link to its trade, the trade's stop and target at close, and — new
 * here — the result's three exit facts, which the create route refuses (D-460). So the **day read** is answered by the
 * real server and then given those values in the browser, together with the `exit_slippage` the server would have
 * derived from them. That the server derives it — from which trade, on which day, for which account — is
 * `exit-slippage.integration.test.ts`'s, against the real route; that a sync writes the three is
 * `day-sync.integration.test.ts`'s. What this proves is the screen.
 *
 * "Trade Alpha" is the suite's gold long from 4394.12. Closed in two parts: by hand at 4400.00, then the stop took the
 * rest at 4390.75 against a stop at close of 4391.00 — 0.25 worse. "Trade Charlie" was taken by its target at 4403.64
 * against 4403.54 — 0.10 better. "Close Delta" is a result he typed: no exit price, so no line at all.
 *
 * Since UX-5 (0028, D-498) each of Alpha's two closes also says which part of the trade it closed — 0.01 of its 0.02 —
 * and Charlie's, which closed the whole trade, says nothing. The part is the day read's `closed_parts`, stubbed here
 * with the rest; that the server derives it is `closed-part.test.ts`'s and `exit-slippage.integration.test.ts`'s.
 */

type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const rowOf = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })

async function exits(page: Page, name: string): Promise<void> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const position = { ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE' as const, entry_price_scaled: 439_412, target_price_scaled: 440_354 }
  const alpha = await postCard(page, { ...position, body: 'Trade Alpha', mt5_broker_time: `${today}T10:00:00` })
  const charlie = await postCard(page, { ...position, body: 'Trade Charlie', mt5_broker_time: `${today}T10:05:00` })
  const result = { account_id: accountId, kind: 'RESULT' as const, day: today }
  const byHand = await postCard(page, { ...result, body: 'Close One', profit_minor: 588, loss_minor: 0, mt5_broker_time: `${today}T12:17:03` })
  const stopped = await postCard(page, { ...result, body: 'Close Two', profit_minor: 0, loss_minor: 337, mt5_broker_time: `${today}T12:40:10` })
  const taken = await postCard(page, { ...result, body: 'Close Three', profit_minor: 1904, loss_minor: 0, mt5_broker_time: `${today}T13:02:44` })
  await postCard(page, { ...result, body: 'Close Delta', profit_minor: 4200, loss_minor: 0 })

  const exitOf: Record<string, Partial<Card>> = {
    [byHand.id]: { settles_card_id: alpha.id, exit_price_scaled: 440_000, exit_price_scale: 100, exit_reason: 'OTHER', closed_volume_lots_hundredths: 1 },
    [stopped.id]: { settles_card_id: alpha.id, exit_price_scaled: 439_075, exit_price_scale: 100, exit_reason: 'STOP', closed_volume_lots_hundredths: 1 },
    [taken.id]: { settles_card_id: charlie.id, exit_price_scaled: 440_364, exit_price_scale: 100, exit_reason: 'TARGET', closed_volume_lots_hundredths: 2 },
  }
  const closed_parts: ClosedParts = { [byHand.id]: { closed: 1, of: 2 }, [stopped.id]: { closed: 1, of: 2 } }
  const exit_slippage: ExitSlippages = { [stopped.id]: { against: 'STOP', scaled: -25 }, [taken.id]: { against: 'TARGET', scaled: 10 } }

  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[]; exit_slippage: ExitSlippages; closed_parts: ClosedParts }
    expect(day.exit_slippage, 'the real read answers the key, empty until a sync has written an exit').toEqual({})
    expect(day.closed_parts, 'and the parts, likewise').toEqual({})
    const cards = day.cards.map((card): Card => {
      if (card.id in exitOf) return { ...card, mt5_ticket: `DEAL:${String(900_000_000 + card.sort_index)}`, ...exitOf[card.id] }
      if (card.id !== alpha.id && card.id !== charlie.id) return card
      return { ...card, close_stop_scaled: 439_100, close_target_scaled: 440_354 }
    })
    const settling = (tradeId: string): Card[] => cards.filter((card) => card.settles_card_id === tradeId)
    await route.fulfill({ response, json: { ...day, cards, settlements: { [alpha.id]: settling(alpha.id), [charlie.id]: settling(charlie.id) }, exit_slippage, closed_parts } })
  })

  await openDayOf(page, accountId, today)
  await unfoldAll(page)
}

test('a result shows its exit price, and a stop or a target fill its slippage, the level named', async ({ page }) => {
  await exits(page, 'Exit en')

  const stopped = rowOf(page, 'Close Two').locator('[data-exit-line]')
  await expect(stopped.locator('[data-exit-price]')).toHaveText('4390.75')
  await expect(stopped.locator('[data-exit-slippage]')).toHaveAttribute('data-exit-slippage', 'STOP')
  // The part of the trade it closed comes first: this was half of Alpha's 0.02.
  await expect(stopped.locator('[data-closed-part]')).toHaveText('Closed0.01 of 0.02')
  await expect(stopped).toHaveText('Closed0.01 of 0.02Exit price4390.75stop slippage−0.25')

  const taken = rowOf(page, 'Close Three').locator('[data-exit-line]')
  await expect(taken.locator('[data-exit-slippage]')).toHaveAttribute('data-exit-slippage', 'TARGET')
  // It closed the whole of Charlie: no part is said.
  await expect(taken).toHaveText('Exit price4403.64target slippage+0.10')
  await expect(taken.locator('[data-closed-part]')).toHaveCount(0)

  // A hand close: the price, and nothing said of slippage.
  const byHand = rowOf(page, 'Close One').locator('[data-exit-line]')
  await expect(byHand).toHaveText('Closed0.01 of 0.02Exit price4400.00')
  await expect(byHand.locator('[data-exit-slippage]')).toHaveCount(0)

  // A result he typed holds no exit price: no line, never a zero.
  await expect(rowOf(page, 'Close Delta')).toBeVisible()
  await expect(rowOf(page, 'Close Delta').locator('[data-exit-line]')).toHaveCount(0)
})

test("a trade's outcome line lists each close as broker time · part closed · exit price · slippage when known", async ({ page }) => {
  await exits(page, 'Exit outcome')

  const alpha = rowOf(page, 'Trade Alpha').locator('[data-outcome]')
  await expect(alpha.locator('[data-outcome-close]')).toHaveText(['12:17:03 · 0.01 of 0.02 · 4400.00', '12:40:10 · 0.01 of 0.02 · 4390.75 · stop slippage −0.25'])
  // The figures UX-2 put there are where they were: the net of the two closes, and R from the stop when set.
  await expect(alpha.locator('[data-outcome-net]')).toHaveText('Net +2.51 USD')
  await expect(alpha.locator('[data-outcome-r]')).toHaveText('+0.27R')
  await expect(alpha.locator('[data-outcome-stop]')).toHaveText('Stop at close 4391.00')

  const charlie = rowOf(page, 'Trade Charlie').locator('[data-outcome]')
  await expect(charlie.locator('[data-outcome-close]')).toHaveText(['13:02:44 · 4403.64 · target slippage +0.10'])
})

test('the result’s edit form reads the exit price out, and offers no box for it', async ({ page }) => {
  await exits(page, 'Exit form')

  await rowOf(page, 'Close Two').getByRole('button', { name: 'Edit' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[aria-live="polite"]').filter({ hasText: 'Exit price' })).toContainText('Exit price4390.75')
  await expect(dialog.getByLabel('Exit price')).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)
})

test.describe('in Farsi', () => {
  test.use({ storageState: FARSI })

  test('the result’s line and the outcome line read in Farsi, their figures Latin', async ({ page }) => {
    await exits(page, 'Exit fa')

    await expect(rowOf(page, 'Close Two').locator('[data-exit-line]')).toHaveText('حجم بسته‌شده0.01 از 0.02 لاتقیمت خروج4390.75اسلیپیج حد ضرر−0.25')
    await expect(rowOf(page, 'Close Three').locator('[data-exit-line]')).toHaveText('قیمت خروج4403.64اسلیپیج حد سود+0.10')
    await expect(rowOf(page, 'Trade Alpha').locator('[data-outcome-close]')).toHaveText(['12:17:03 · 0.01 از 0.02 لات · 4400.00', '12:40:10 · 0.01 از 0.02 لات · 4390.75 · اسلیپیج حد ضرر −0.25'])
  })
})

/**
 * **A sell whose Bid reached its take-profit, with no target fill** (UX-5, D-500) — his FeneFX position 12497401, in
 * the suite's gold: short from 4394.12, target 4385.00, the lowest Bid 4384.80, closed by hand. The rule itself is
 * `exit-slippage.test.ts`'s, case by case; this is that the trade's card says it, once, and a buy's never does.
 */
async function touched(page: Page, name: string): Promise<void> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const long = { ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE' as const, entry_price_scaled: 439_412, target_price_scaled: 440_354 }
  const short = { ...long, direction: 'SHORT' as const, stop_price_scaled: 439_900, target_price_scaled: 438_500 }
  const sell = await postCard(page, { ...short, body: 'Trade Sell', mt5_broker_time: `${today}T10:00:00` })
  const buy = await postCard(page, { ...long, body: 'Trade Buy', mt5_broker_time: `${today}T10:05:00` })
  const result = { account_id: accountId, kind: 'RESULT' as const, day: today, profit_minor: 300, loss_minor: 0 }
  const closes = new Map([
    [(await postCard(page, { ...result, body: 'Close Sell', mt5_broker_time: `${today}T12:17:03` })).id, sell.id],
    [(await postCard(page, { ...result, body: 'Close Buy', mt5_broker_time: `${today}T12:20:00` })).id, buy.id],
  ])
  // Each reached its own target on the bars and was closed by hand: the sell's lowest Bid, the buy's highest.
  const read: Record<string, Partial<Card>> = {
    [sell.id]: { close_stop_scaled: 439_900, close_target_scaled: 438_500, mfe_price_scaled: 438_480, mae_price_scaled: 439_600, avg_exit_price_scaled: 439_100, excursion_timeframe: 'M1' },
    [buy.id]: { close_stop_scaled: 438_941, close_target_scaled: 440_354, mfe_price_scaled: 440_400, mae_price_scaled: 439_200, avg_exit_price_scaled: 439_800, excursion_timeframe: 'M1' },
  }
  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[] }
    const cards = day.cards.map((card): Card => {
      const settles = closes.get(card.id)
      if (settles !== undefined) return { ...card, settles_card_id: settles, mt5_ticket: `DEAL:${String(900_000_000 + card.sort_index)}`, exit_reason: 'OTHER' }
      return card.id in read ? { ...card, mt5_ticket: `DEAL:${String(800_000_000 + card.sort_index)}`, ...read[card.id] } : card
    })
    const settlements = Object.fromEntries([sell, buy].map((trade) => [trade.id, cards.filter((card) => card.settles_card_id === trade.id)]))
    await route.fulfill({ response, json: { ...day, cards, settlements } })
  })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
}

test('a sell whose Bid reached its target with no target fill says so, once and quietly — and a buy never does', async ({ page }) => {
  await touched(page, 'Touched en')

  const sell = rowOf(page, 'Trade Sell').locator('[data-outcome="closed"]')
  await expect(sell.locator('[data-outcome-target-touched]')).toHaveText('Target touched on Bid but not filled (spread)')
  await expect(sell.locator('[data-outcome-target-touched]')).toHaveCount(1)
  // The buy went through its target on the same bars: its target fills on Bid, so there is nothing of the kind to say.
  await expect(rowOf(page, 'Trade Buy').locator('[data-outcome="closed"]')).toBeVisible()
  await expect(rowOf(page, 'Trade Buy').locator('[data-outcome-target-touched]')).toHaveCount(0)
})

test.describe('in Farsi, the touched target', () => {
  test.use({ storageState: FARSI })

  test('reads as the owner wrote it', async ({ page }) => {
    await touched(page, 'Touched fa')
    await expect(rowOf(page, 'Trade Sell').locator('[data-outcome-target-touched]')).toHaveText('حد سود روی Bid لمس شد ولی پر نشد (اسپرد)')
  })
})
