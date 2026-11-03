import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { parseDecimalToScaled } from '../shared/price.ts'
import type { Card } from '../shared/schemas/card.ts'
import { dialogClosed, openADay, pressCardAction, readScreen, toastOf, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A saved plan's four figures, onto the clipboard** (14b, D-207) — Volume, Price, Stop Loss and Take Profit, the
 * four boxes of MetaTrader's order ticket, so a plan is pasted there rather than retyped.
 *
 * The plan is the brief's own: 1.50 lot, gold long from 3358.42, stop 3352.10, target 3371.30. What the clipboard
 * holds is compared with the **row the server returns**, parsed at the field's scale — never with the figure on
 * screen, which is the other side of the trap this guards (`clipboardValue.ts`).
 *
 * **Cannot see:** a five-decimal instrument — gold is the only one the journal has, and no screen adds another;
 * `clipboardValue.test.ts` holds scales 1 to 100000. Nor what MetaTrader makes of the paste: that is the owner's
 * browser list.
 */

const EXPECTED = { volume: '1.50', entry: '3358.42', stop: '3352.10', target: '3371.30' } as const
type Field = keyof typeof EXPECTED
const COLUMN = {
  volume: 'volume_lots_hundredths',
  entry: 'entry_price_scaled',
  stop: 'stop_price_scaled',
  target: 'target_price_scaled',
} as const satisfies Record<Field, keyof Card>
/** Written out rather than imported: the two happen to be equal, and a test should not lean on that. */
const LOT_SCALE = 100
const GOLD_PRICE_SCALE = 100
const LABEL = { volume: 'Copy size', entry: 'Copy entry', stop: 'Copy stop', target: 'Copy target' } as const

const planRow = (page: Page): Locator => page.locator('ol > li').filter({ hasText: '#plan' })
const copyButton = (page: Page, field: Field): Locator => planRow(page).getByRole('button', { name: LABEL[field], exact: true })
const readClipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText())
const writeClipboard = (page: Page, text: string): Promise<void> => page.evaluate((value) => navigator.clipboard.writeText(value), text)

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
})

/** A fresh account holding the plan, reloaded so the day shows it; returns the stored row. */
async function aSavedPlan(page: Page, name: string): Promise<Card> {
  await openADay(page, name)
  // The clipboard API exists only in a secure context. The suite's own origin is one; assert it rather than assume.
  expect(await page.evaluate(() => window.isSecureContext), 'the app is served from a secure context').toBe(true)

  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const { id } = await postCard(page, {
    account_id: accountId,
    kind: 'PLAN',
    day: today,
    symbol: 'XAUUSD',
    direction: 'LONG',
    entry_price_scaled: 335_842,
    stop_price_scaled: 335_210,
    target_price_scaled: 337_130,
    volume_lots_hundredths: 150,
    risk_pct_bp: 100,
    risk_input_mode: 'PERCENT',
  })
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  await expect(copyButton(page, 'volume')).toBeVisible()

  const response = await page.request.get(`/api/accounts/${accountId}/days/${today}`)
  const { cards } = (await response.json()) as { cards: Card[] }
  const row = cards.find((card) => card.id === id)
  expect(row, 'the plan is on the day').toBeDefined()
  return row as Card
}

test('each of the four copies the number in the row, as a plain number, and the card stays shut', async ({ page }) => {
  const row = await aSavedPlan(page, 'Copy plan')

  for (const field of Object.keys(EXPECTED) as Field[]) {
    await writeClipboard(page, 'before')
    await copyButton(page, field).click()
    await expect.poll(() => readClipboard(page), `${field} is on the clipboard`).toBe(EXPECTED[field])

    const scale = field === 'volume' ? LOT_SCALE : GOLD_PRICE_SCALE
    expect(parseDecimalToScaled(await readClipboard(page), scale, field), `${field} reads back as the row`).toBe(row[COLUMN[field]])
    await expect(copyButton(page, field), `${field} says it copied`).toHaveAttribute('data-state', 'copied')
    // One message, said again for each figure: the same toast, refreshed (D-818).
    await expect(toastOf(page, 'copy-figure')).toHaveCount(1)
    await expect(toastOf(page, 'copy-figure').locator('[data-toast-text]')).toHaveText('Copied')
    await expect(page.locator('dialog'), `copying ${field} opened nothing`).toHaveCount(0)
  }

  // The precondition that makes "opened nothing" mean something: the same card, clicked on a figure, does open — to
  // read it, since READ-1; Esc puts it away.
  await planRow(page).getByText('3371.30', { exact: true }).click()
  await expect(readScreen(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await dialogClosed(page)
})

/**
 * **Visible at rest, after the value, never over the label** (owner's ruling 2026-10-14, D-555 — replacing D-545's "shown
 * on pointing", which on his desktop showed nothing at all). Muted until pointed at; the card does not move when it is.
 */
test('every icon is visible with nothing pointed at, after its value, and the labels all show', async ({ page }) => {
  await aSavedPlan(page, 'Copy at rest')
  await page.mouse.move(0, 0)

  for (const field of ['volume', 'entry', 'stop', 'target'] as const) {
    const icon = copyButton(page, field)
    await expect(icon, `${field}: visible with no hover`).toBeVisible()
    expect(Number(await icon.evaluate((element) => getComputedStyle(element).opacity)), `${field}: muted, but there`).toBeGreaterThanOrEqual(0.5)
  }
  for (const label of ['Size', 'Entry', 'Stop', 'Target']) {
    await expect(planRow(page).getByText(label, { exact: true }), `${label}: the label is never covered`).toBeVisible()
  }

  // After its value: in the reading order of the figure's own row, the value comes first and the icon follows it.
  const figure = planRow(page).locator('span[dir="ltr"]', { hasText: /^3358\.42$/ }).first()
  const follows = await figure.evaluate((value) => {
    const icon = value.parentElement?.querySelector('[data-copy]')
    return icon !== null && icon !== undefined && (value.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  })
  expect(follows, 'the icon comes after the value').toBe(true)

  const before = await planRow(page).boundingBox()
  await copyButton(page, 'entry').hover()
  await expect(copyButton(page, 'entry')).toHaveCSS('opacity', '1')
  expect((await planRow(page).boundingBox())?.height, 'the card keeps its height').toBe(before?.height)
})

test('the icons are reached from the keyboard, and the trade recorded from the plan carries them', async ({ page }) => {
  await aSavedPlan(page, 'Copy keyboard')
  await writeClipboard(page, 'before')

  await copyButton(page, 'entry').focus()
  await page.keyboard.press('Tab')
  await expect(copyButton(page, 'stop'), 'the next stop in the tab order is the next figure').toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => readClipboard(page)).toBe(EXPECTED.stop)
  await expect(page.locator('dialog')).toHaveCount(0)

  // Record the trade from the plan's card (the strip, which had no icons, left in D-811): the trade carries the same
  // four figures, and — since 14e (D-217) — the same icons.
  await pressCardAction(page, planRow(page), 'Record the trade')
  await page.getByRole('dialog').getByRole('button', { name: 'Add Trade' }).click()
  await dialogClosed(page)
  const trade = page.locator('ol > li').filter({ hasText: '#trade' })
  await expect(trade.getByText('3358.42', { exact: true }), 'the trade shows the entry').toBeVisible()
  await expect(trade.getByRole('button', { name: /^Copy / }), 'the trade has all four (D-217)').toHaveCount(4)
})

test('a copy that fails says so, and the clipboard keeps what it had', async ({ page }) => {
  await aSavedPlan(page, 'Copy refused')
  await writeClipboard(page, 'before')

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('refused by the test'))
  })
  await copyButton(page, 'entry').click()
  const alert = toastOf(page, 'copy-figure')
  await expect(alert).toHaveCount(1)
  await expect(alert).toHaveAttribute('data-toast-tone', 'error')
  await expect(alert.locator('[data-toast-text]')).toHaveText('Not copied — the clipboard still holds what was there before.')
  await expect(copyButton(page, 'entry')).toHaveAttribute('data-state', 'failed')
  expect(await readClipboard(page), 'nothing was written').toBe('before')
  await expect(page.locator('dialog')).toHaveCount(0)

  // No clipboard at all — a page opened over plain HTTP from another machine — is the same failure, not a silence. An
  // error stays until closed, so the first is closed: the toast that follows is the second press's own.
  await alert.locator('[data-toast-close]').click()
  await expect(alert).toHaveCount(0)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
  })
  await copyButton(page, 'target').click()
  await expect(copyButton(page, 'target')).toHaveAttribute('data-state', 'failed')
  await expect(alert).toHaveCount(1)
  await expect(alert.locator('[data-toast-text]')).toHaveText('Not copied — the clipboard still holds what was there before.')
})

test('Farsi copies the same string, and so does the light theme', async ({ page }) => {
  await aSavedPlan(page, 'Copy in Farsi')
  await page.evaluate((key) => { localStorage.setItem(key, 'fa') }, LANGUAGE_STORAGE_KEY)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  // Asserted here, where the test relies on it: a reload is exactly what can undo a mode (§7, 12b-3).
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  const entry = planRow(page).getByRole('button', { name: 'کپی قیمت ورود', exact: true })
  await writeClipboard(page, 'before')
  await entry.click()
  await expect.poll(() => readClipboard(page), 'Latin digits, no grouping, in Farsi too').toBe(EXPECTED.entry)
  await expect(toastOf(page, 'copy-figure')).toHaveCount(1)
  await expect(toastOf(page, 'copy-figure').locator('[data-toast-text]')).toHaveText('کپی شد')
  await expect(page.locator('dialog')).toHaveCount(0)
})
