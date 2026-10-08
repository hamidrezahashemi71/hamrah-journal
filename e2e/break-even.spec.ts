import { expect, test, type Locator, type Page } from '@playwright/test'

import { pick } from './form-cases.ts'
import { dialogClosed, openADay } from './helpers.ts'

/**
 * **Break-even win rate** (14, D-203): `1 / (1 + R)` beside the R:R — on the plan form and in the calculator with
 * "before costs" said once, on the saved plan as the plain figure, and nowhere on a trade.
 *
 * Gold, 4400.00 with a 1.00 stop: a target 2.00 away is 2R, which needs 33.33%; 1.50 away is 1.50 R, 40.00%.
 */

const dialog = (page: Page) => page.getByRole('dialog')
const box = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true })
const readout = (page: Page) => dialog(page).locator('[aria-live="polite"]').filter({ hasText: 'R:R' })
/** A figure: the element holding its label span and its value span (`column.spec.ts`' reading). */
const figure = (scope: Locator, label: string): Locator => scope.getByText(label, { exact: true }).locator('..')
const rowOf = (page: Page, hashtag: string): Locator => page.locator('ol > li').filter({ hasText: hashtag })

async function fill(page: Page, label: string, value: string): Promise<void> {
  await box(page, label).fill(value)
  await box(page, label).press('Tab')
}

async function aPosition(page: Page, target: string): Promise<void> {
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await pick(page, 'Symbol', 'XAUUSD')
  await fill(page, 'Entry', '4400.00')
  await fill(page, 'Stop', '4399.00')
  await fill(page, 'Target', target)
}

test('a plan shows the win rate its R:R needs, before costs, and the saved card keeps the figure', async ({ page }) => {
  await openADay(page, 'Break-even plan')
  await page.getByRole('button', { name: '#plan' }).click()
  await aPosition(page, '4402.00')

  const breakEven = figure(readout(page), 'Break-even')
  await expect(breakEven).toContainText('33.33%')
  await expect(breakEven, 'the caveat is on the form').toContainText('before costs')

  await fill(page, 'Target', '4401.50')
  await expect(breakEven).toContainText('40.00%')

  // No target, no ratio — and no figure: an em dash, never 100%.
  await fill(page, 'Target', '')
  await expect(breakEven).toContainText('—')
  await expect(breakEven).not.toContainText('%')

  await fill(page, 'Target', '4402.00')
  await dialog(page).getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)

  const plan = rowOf(page, '#plan')
  await expect(figure(plan, 'Break-even')).toHaveText('Break-even33.33%')
  await expect(plan, 'the caveat is said once, on the form — not on every card').not.toContainText('before costs')

  // The strip reads the same block, and passes nothing beside its R:R.
  const strip = page.getByRole('region', { name: /^Open plans/ })
  await expect(figure(strip, 'R:R')).toHaveText('R:R2.00')
  await expect(strip.getByText('Break-even', { exact: true })).toHaveCount(0)
})

test('a trade shows no break-even, on the form or on the card', async ({ page }) => {
  await openADay(page, 'Break-even trade')
  await page.getByRole('button', { name: '#trade' }).click()
  await aPosition(page, '4402.00')
  await fill(page, 'Volume (lots)', '1.00')

  await expect(figure(readout(page), 'R:R')).toContainText('2.00')
  await expect(readout(page).getByText('Break-even', { exact: true })).toHaveCount(0)

  await dialog(page).getByRole('button', { name: 'Add Trade' }).click()
  await dialogClosed(page)
  const trade = rowOf(page, '#trade')
  await expect(figure(trade, 'R:R')).toHaveText('R:R2.00')
  await expect(trade.getByText('Break-even', { exact: true })).toHaveCount(0)
})

test('the calculator answers it too', async ({ page }) => {
  await openADay(page, 'Break-even calculator')
  await page.keyboard.press('c')
  await expect(dialog(page)).toBeVisible()
  await aPosition(page, '4403.00')
  await expect(figure(readout(page), 'Break-even')).toContainText('25.00%')
})
