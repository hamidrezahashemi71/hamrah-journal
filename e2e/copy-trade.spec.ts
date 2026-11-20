import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { parseDecimalToScaled } from '../shared/price.ts'
import type { Card } from '../shared/schemas/card.ts'
import { dialogClosed, openADay, readScreen, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'
import { kindRow } from './kind-row.ts'

/**
 * **A saved trade's four figures, onto the clipboard** (14e, D-217) — the reversal of 14b's plan-only icons.
 *
 * The same trap as `copy-plan.spec.ts`, on the other kind: what the clipboard holds is compared with the **row the
 * server returns**, parsed at the field's scale, never with the figure on screen. And the same click surface: a copy
 * icon opens nothing, while a click on the figure beside it does open the card.
 *
 * **Cannot see:** a five-decimal instrument — gold is the only one the journal has; `clipboardValue.trade.test.ts`
 * holds EURUSD on both kinds. Nor what MetaTrader makes of the paste: that is the owner's browser list.
 */

const EXPECTED = { volume: '0.02', entry: '4394.12', stop: '4389.41', target: '4403.54' } as const
type Field = keyof typeof EXPECTED
const COLUMN = {
  volume: 'volume_lots_hundredths',
  entry: 'entry_price_scaled',
  stop: 'stop_price_scaled',
  target: 'target_price_scaled',
} as const satisfies Record<Field, keyof Card>
const LOT_SCALE = 100
const GOLD_PRICE_SCALE = 100
const LABEL = {
  en: { volume: 'Copy size', entry: 'Copy entry', stop: 'Copy stop', target: 'Copy target' },
} as const

const tradeRow = (page: Page): Locator => kindRow(page, 'TRADE')
const readClipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText())
const writeClipboard = (page: Page, text: string): Promise<void> => page.evaluate((value) => navigator.clipboard.writeText(value), text)

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
})

/** A fresh account holding one gold trade — his real fill from 0002's notes — and the row the server stored. */
async function aSavedTrade(page: Page, name: string): Promise<Card> {
  await openADay(page, name)
  expect(await page.evaluate(() => window.isSecureContext), 'the app is served from a secure context').toBe(true)

  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const { id } = await postCard(page, {
    account_id: accountId,
    kind: 'TRADE',
    day: today,
    symbol: 'XAUUSD',
    direction: 'LONG',
    entry_price_scaled: 439_412,
    stop_price_scaled: 438_941,
    target_price_scaled: 440_354,
    volume_lots_hundredths: 2,
    risk_pct_bp: 100,
    risk_input_mode: 'PERCENT',
  })
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  await expect(tradeRow(page)).toBeVisible()

  const response = await page.request.get(`/api/accounts/${accountId}/days/${today}`)
  const { cards } = (await response.json()) as { cards: Card[] }
  const row = cards.find((card) => card.id === id)
  expect(row, 'the trade is on the day').toBeDefined()
  return row as Card
}

test('a trade copies each of the four as the number in its row, and the card stays shut', async ({ page }) => {
  const row = await aSavedTrade(page, 'Copy trade')

  for (const field of Object.keys(EXPECTED) as Field[]) {
    const button = tradeRow(page).getByRole('button', { name: LABEL.en[field], exact: true })
    await writeClipboard(page, 'before')
    await button.click()
    await expect.poll(() => readClipboard(page), `${field} is on the clipboard`).toBe(EXPECTED[field])

    const scale = field === 'volume' ? LOT_SCALE : GOLD_PRICE_SCALE
    expect(parseDecimalToScaled(await readClipboard(page), scale, field), `${field} reads back as the row`).toBe(row[COLUMN[field]])
    await expect(button, `${field} says it copied`).toHaveAttribute('data-state', 'copied')
    await expect(page.locator('dialog'), `copying ${field} opened nothing`).toHaveCount(0)
  }

  // The precondition that makes "opened nothing" mean something: the same card, clicked on a figure, does open — to
  // read it, since READ-1; Esc puts it away.
  await tradeRow(page).getByText('4403.54', { exact: true }).click()
  await expect(readScreen(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await dialogClosed(page)
})

test('a trade copies the same strings in Farsi', async ({ page }) => {
  const row = await aSavedTrade(page, 'Copy trade in Farsi')
  await page.evaluate((key) => { localStorage.setItem(key, 'fa') }, LANGUAGE_STORAGE_KEY)
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa')

  // Every icon on the row, in ticket order — located by position rather than by label, so this checks the strings
  // without restating the Farsi labels `copy-plan.spec.ts` already pins.
  const icons = tradeRow(page).locator('button[data-copy]')
  await expect(icons).toHaveCount(4)
  const fields = Object.keys(EXPECTED) as Field[]
  for (const [index, field] of fields.entries()) {
    await writeClipboard(page, 'before')
    await icons.nth(index).click()
    await expect.poll(() => readClipboard(page), `${field} in Farsi: Latin digits, no grouping`).toBe(EXPECTED[field])
    const scale = field === 'volume' ? LOT_SCALE : GOLD_PRICE_SCALE
    expect(parseDecimalToScaled(await readClipboard(page), scale, field)).toBe(row[COLUMN[field]])
    await expect(page.locator('dialog')).toHaveCount(0)
  }
})
