import { expect, test, type Locator, type Page } from '@playwright/test'

import { pick } from './form-cases.ts'
import { openADay } from './helpers.ts'
import { accountOnPage, goldPlan, loss, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Risk in open plans** (14, D-204): money summed, divided once by the balance now — and said to be what it is.
 *
 * By hand, on a $10,000.00 account:
 * - plan A, 1.00 stop × 1.00 lot = $100.00, written at $10,000 → its card reads 1.00%
 * - a $5,000.00 loss, filed yesterday → the balance is $5,000.00
 * - plan B, 2.00 stop × 0.25 lot = $50.00, written at $5,000 → its card reads 1.00%
 * - plan C, a direction and nothing else → listed, and counts for nothing
 *
 * Open risk is $150.00 of $5,000.00 = **3.00%** — not the 2.00% the two cards add up to.
 */
const strip = (page: Page) => page.getByRole('region', { name: /^Open plans/ })
const dialog = (page: Page) => page.getByRole('dialog')
const riskLine = (page: Page): Locator => strip(page).getByText('At risk in open plans', { exact: true }).locator('..')

async function fill(page: Page, label: string, value: string): Promise<void> {
  await dialog(page).getByLabel(label, { exact: true }).fill(value)
  await dialog(page).getByLabel(label, { exact: true }).press('Tab')
}

test('the strip sums the money its plans risk, divides once by the balance now, and says what it leaves out', async ({ page }) => {
  await openADay(page, 'Open risk')
  const accountId = accountOnPage(page)
  const { today, yesterday } = todayAndYesterday()

  await postCard(page, goldPlan(accountId, today, 439_900, 100))
  await postCard(page, loss(accountId, yesterday, 500_000))
  await postCard(page, goldPlan(accountId, today, 439_800, 25))
  await postCard(page, { account_id: accountId, kind: 'PLAN', day: today, direction: 'SHORT' })
  await page.reload()

  await expect(strip(page).getByRole('listitem')).toHaveCount(3)
  // The precondition that makes this case worth having: each card says 1.00%, so adding labels would say 2.00%.
  await expect(strip(page).getByText('100.00 USD · 1.00%')).toHaveCount(1)
  await expect(strip(page).getByText('50.00 USD · 1.00%')).toHaveCount(1)

  await expect(riskLine(page)).toHaveText('At risk in open plans 150.00 USD · 3.00%')
  await expect(strip(page)).toContainText('Plans with a stop and a size. Trades not yet closed are not counted.')
  // The strip is still found by its name, and the figure is not part of it.
  await expect(strip(page).getByRole('heading')).toHaveText(/^Open plans\s*3$/)
})

test('a new plan says where it takes the total, while it can still change', async ({ page }) => {
  await openADay(page, 'Open risk form')
  const accountId = accountOnPage(page)
  const { today, yesterday } = todayAndYesterday()
  await postCard(page, goldPlan(accountId, today, 439_900, 100))
  await postCard(page, loss(accountId, yesterday, 500_000))
  await postCard(page, goldPlan(accountId, today, 439_800, 25))
  await page.reload()
  await expect(riskLine(page)).toContainText('3.00%')

  // 1.00% of $5,000.00 over a 1.00 stop is 0.50 lot, $50.00: the three together are $200.00, 4.00%.
  await page.getByRole('button', { name: '#plan' }).click()
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await pick(page, 'Symbol', 'XAUUSD')
  await fill(page, 'Entry', '4400.00')
  await fill(page, 'Stop', '4399.00')
  await fill(page, 'Target', '4402.00')
  await expect(dialog(page)).toContainText('With your 2 open plans, this takes you to 4.00%.')

  // Doubling the size moves it as he types: $250.00 of $5,000.00.
  await fill(page, 'Volume (lots)', '1.00')
  await expect(dialog(page)).toContainText('With your 2 open plans, this takes you to 5.00%.')
})

test('with no other plan open, the form says nothing about a total', async ({ page }) => {
  await openADay(page, 'Open risk alone')
  await page.getByRole('button', { name: '#plan' }).click()
  // He picks gold: with two instruments the journal no longer picks one for him (D-273, D-305).
  await pick(page, 'Symbol', 'XAUUSD')
  await fill(page, 'Entry', '4400.00')
  await fill(page, 'Stop', '4399.00')
  await expect(dialog(page).locator('[aria-live="polite"]').filter({ hasText: 'R:R' })).toContainText('100.00 USD')
  await expect(dialog(page)).not.toContainText('open plan')
})
