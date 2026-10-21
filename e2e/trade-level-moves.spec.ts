import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { TimelineMove } from '../shared/level-moves/timeline.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { tokenColour, unfoldAll } from './helpers.ts'
import { goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A `#trade` card shows its stop and target moves while the position is still open** (STOP-HIST-1, D-571).
 *
 * **What is stubbed and what is real** — `excursion.spec.ts`'s arrangement. The card is a real row written through the
 * app's create route. What only MetaTrader writes cannot be written that way (the run has no connector and no recorder,
 * D-241): the trade's position ticket, who saw its stop set, and the moves the live guard keeps. So the **day read** is
 * answered by the real server and then given those in the browser. That the moves are read and kept is
 * `migrate-level-moves.integration.test.ts`'s; that each step's R is right is `timeline.test.ts`'s. This is the screen.
 *
 * The suite's gold long from 4394.12 with its stop when set at 4389.41 — 4.71 away, so 1R is 4.71. The stop went to
 * 4391.00 at 12:31 (−3.12 → −0.66R), past the entry to 4396.00 at 13:05 (+1.88 → «قفل +0.40R»), then back down to
 * 4390.00 at 13:20 — 6.00 away from the entry, «گشاد شد −1.27R». The target went from 4403.54 out to 4405.00 at 12:40.
 */
type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }
test.use({ storageState: FARSI })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const TICKET = 'POSITION:14178684'
const rowOf = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })

test('an open trade shows its latest stop first, the whole history a press away, and each step in R', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Level moves', NO_RULES)
  const trade = await postCard(page, {
    ...goldPlan(accountId, today, 438_941, 2), kind: 'TRADE', entry_price_scaled: 439_412, target_price_scaled: 440_354,
    body: 'Open long', mt5_broker_time: `${today}T12:05:00`,
  })
  const move = (time: string, level: TimelineMove['level'], to: number): TimelineMove => ({ level, broker_time: `${today}T${time}`, price_scale: 100, to_scaled: to })
  const moves = [move('12:31:00', 'SL', 439_100), move('12:40:00', 'TP', 440_500), move('13:05:00', 'SL', 439_600), move('13:20:00', 'SL', 439_000)]

  await page.route(new RegExp(`/api/accounts/${accountId}/days/${today}$`), async (route: Route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: Card[] }
    const cards = day.cards.map((card): Card => (card.id === trade.id
      ? { ...card, mt5_ticket: 'DEAL:800000001', mt5_position_ticket: TICKET, stop_source: 'ORDER', stop_set_broker_time: `${today}T12:05:00` }
      : card))
    await route.fulfill({ response, json: { ...day, cards, level_moves: { [TICKET]: moves } } })
  })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)

  const card = rowOf(page, 'Open long')
  await expect(card.locator('[data-outcome="open"]')).toBeVisible()

  // Under «حد ضرر اولیه»: the latest alone — away from the entry, in the widened tone.
  const stop = card.locator('[data-level-history="SL"]')
  await expect(card.locator('[data-stop-line="when-set"] + [data-level-history="SL"]')).toBeVisible()
  await expect(stop.locator('[data-level-step]')).toHaveCount(1)
  await expect(stop.locator('[data-level-step]')).toContainText('4390.00')
  await expect(stop.locator('[data-level-step]')).toContainText('(13:20)')
  await expect(stop.locator('[data-level-tag="widened"]')).toHaveText('گشاد شد −1.27R')

  // The whole history, oldest first.
  await stop.locator('[data-level-history-toggle]').click()
  const steps = stop.locator('[data-level-step]')
  await expect(steps).toHaveCount(4)
  await expect(steps.nth(0)).toHaveText('4389.41')
  // Toward the entry and still losing: his «کمتر شد», neutral; past the entry: «قفل», in the profit's green (D-621).
  await expect(steps.nth(1)).toHaveText('4391.00(12:31)کمتر شد −0.66R')
  await expect(stop.locator('[data-level-tag="reduced"]')).toHaveCSS('color', await tokenColour(page, '--text-secondary'))
  await expect(steps.nth(2)).toHaveText('4396.00(13:05)قفل +0.40R')
  await expect(stop.locator('[data-level-tag="locked"]')).toHaveCSS('color', await tokenColour(page, '--profit'))
  await expect(steps.nth(3)).toHaveText('4390.00(13:20)گشاد شد −1.27R')
  await expect(stop.locator('[data-level-history-toggle]')).toHaveText('کمتر')

  // The target the same way: pushed further out is away from the entry too.
  const target = card.locator('[data-level-history="TP"]')
  await expect(target.locator('[data-level-step]')).toHaveText('4405.00(12:40)گشاد شد +0.31R')

  // Numerals stay Latin in Farsi.
  expect(/[۰-۹٠-٩]/.test(await card.locator('[data-level-history]').allInnerTexts().then((texts) => texts.join(' ')))).toBe(false)
})
