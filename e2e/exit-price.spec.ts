import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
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
 */

type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }] }] }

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
    [byHand.id]: { settles_card_id: alpha.id, exit_price_scaled: 440_000, exit_price_scale: 100, exit_reason: 'OTHER' },
    [stopped.id]: { settles_card_id: alpha.id, exit_price_scaled: 439_075, exit_price_scale: 100, exit_reason: 'STOP' },
    [taken.id]: { settles_card_id: charlie.id, exit_price_scaled: 440_364, exit_price_scale: 100, exit_reason: 'TARGET' },
  }
  const exit_slippage: ExitSlippages = { [stopped.id]: { against: 'STOP', scaled: -25 }, [taken.id]: { against: 'TARGET', scaled: 10 } }

  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[]; exit_slippage: ExitSlippages }
    expect(day.exit_slippage, 'the real read answers the key, empty until a sync has written an exit').toEqual({})
    const cards = day.cards.map((card): Card => {
      if (card.id in exitOf) return { ...card, mt5_ticket: `DEAL:${String(900_000_000 + card.sort_index)}`, ...exitOf[card.id] }
      if (card.id !== alpha.id && card.id !== charlie.id) return card
      return { ...card, close_stop_scaled: 439_100, close_target_scaled: 440_354 }
    })
    const settling = (tradeId: string): Card[] => cards.filter((card) => card.settles_card_id === tradeId)
    await route.fulfill({ response, json: { ...day, cards, settlements: { [alpha.id]: settling(alpha.id), [charlie.id]: settling(charlie.id) }, exit_slippage } })
  })

  await openDayOf(page, accountId, today)
  await unfoldAll(page)
}

test('a result shows its exit price, and a stop or a target fill its slippage, the level named', async ({ page }) => {
  await exits(page, 'Exit en')

  const stopped = rowOf(page, 'Close Two').locator('[data-exit-line]')
  await expect(stopped.locator('[data-exit-price]')).toHaveText('4390.75')
  await expect(stopped.locator('[data-exit-slippage]')).toHaveAttribute('data-exit-slippage', 'STOP')
  await expect(stopped).toHaveText('Exit price4390.75stop slippage−0.25')

  const taken = rowOf(page, 'Close Three').locator('[data-exit-line]')
  await expect(taken.locator('[data-exit-slippage]')).toHaveAttribute('data-exit-slippage', 'TARGET')
  await expect(taken).toHaveText('Exit price4403.64target slippage+0.10')

  // A hand close: the price, and nothing said of slippage.
  const byHand = rowOf(page, 'Close One').locator('[data-exit-line]')
  await expect(byHand).toHaveText('Exit price4400.00')
  await expect(byHand.locator('[data-exit-slippage]')).toHaveCount(0)

  // A result he typed holds no exit price: no line, never a zero.
  await expect(rowOf(page, 'Close Delta')).toBeVisible()
  await expect(rowOf(page, 'Close Delta').locator('[data-exit-line]')).toHaveCount(0)
})

test("a trade's outcome line lists each close as broker time · exit price · slippage when known", async ({ page }) => {
  await exits(page, 'Exit outcome')

  const alpha = rowOf(page, 'Trade Alpha').locator('[data-outcome]')
  await expect(alpha.locator('[data-outcome-close]')).toHaveText(['12:17:03 · 4400.00', '12:40:10 · 4390.75 · stop slippage −0.25'])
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
  await page.keyboard.press('Escape')
  await dialogClosed(page)
})

test.describe('in Farsi', () => {
  test.use({ storageState: FARSI })

  test('the result’s line and the outcome line read in Farsi, their figures Latin', async ({ page }) => {
    await exits(page, 'Exit fa')

    await expect(rowOf(page, 'Close Two').locator('[data-exit-line]')).toHaveText('قیمت خروج4390.75اسلیپیج حد ضرر−0.25')
    await expect(rowOf(page, 'Close Three').locator('[data-exit-line]')).toHaveText('قیمت خروج4403.64اسلیپیج حد سود+0.10')
    await expect(rowOf(page, 'Trade Alpha').locator('[data-outcome-close]')).toHaveText(['12:17:03 · 4400.00', '12:40:10 · 4390.75 · اسلیپیج حد ضرر −0.25'])
  })
})
