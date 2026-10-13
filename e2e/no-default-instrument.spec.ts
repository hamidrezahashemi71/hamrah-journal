import { expect, test, type Page } from '@playwright/test'

import { pick } from './form-cases.ts'
import { blur, dialogClosed, openADay } from './helpers.ts'

/**
 * **With two instruments the journal picks neither, and the prices wait for him** (D-273, D-305).
 *
 * Every other spec that types a price now picks a symbol first, and says so — they were asserting the
 * journal's alphabetical guess (D-306). This one is new rather than corrected: it is the behaviour day 22
 * exists to create. `instruments` is `ORDER BY symbol`, `US30` sorts before `XAUUSD`, and the default this
 * replaced was `instruments[0]` — an index's multiplier on every new card, with nothing on screen saying so.
 */

const dialog = (page: Page) => page.getByRole('dialog')
const box = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true })
const PRICES = ['Entry', 'Stop', 'Target'] as const
const NOTE = 'Pick a symbol first — the price format depends on it.'

test('a new plan starts on no instrument, with the price boxes inert and saying why', async ({ page }) => {
  await openADay(page, 'No default instrument')
  await page.getByRole('button', { name: '#plan' }).click()

  // Radix reports its value as `data-value`; nothing chosen is no value at all.
  await expect(box(page, 'Symbol')).not.toHaveAttribute('data-value', /./)
  await expect(dialog(page).getByText(NOTE, { exact: true })).toBeVisible()
  for (const label of PRICES) {
    await expect(box(page, label), `${label} waits for a symbol`).toBeDisabled()
    await expect(box(page, label)).toHaveAccessibleDescription(NOTE)
    // No placeholder either: `0.00` would be gold's format, which is the guess this replaces.
    await expect(box(page, label)).toHaveAttribute('placeholder', '')
  }

  // He picks the index, and the boxes come alive at ITS precision — one decimal, not gold's two.
  await pick(page, 'Symbol', 'US30')
  await expect(dialog(page).getByText(NOTE, { exact: true })).toHaveCount(0)
  for (const label of PRICES) {
    await expect(box(page, label)).toBeEnabled()
    await expect(box(page, label)).toHaveAttribute('placeholder', '0.0')
  }

  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)
})

test('the calculator asks the same question rather than answering it for him', async ({ page }) => {
  await openADay(page, 'No default instrument, calculator')
  await blur(page)
  await page.keyboard.press('c')
  await expect(dialog(page).getByRole('heading', { name: 'Position size' })).toBeVisible()

  await expect(box(page, 'Symbol')).not.toHaveAttribute('data-value', /./)
  await expect(box(page, 'Entry')).toBeDisabled()
  await pick(page, 'Symbol', 'XAUUSD')
  await expect(box(page, 'Entry')).toBeEnabled()
  await expect(box(page, 'Entry')).toHaveAttribute('placeholder', '0.00')
})

/**
 * **A draft restored before the instruments arrive keeps its prices — and nothing saves without them**
 * (`data-integrity-reviewer`, day 22). The table is read once per page, so a form opened in its first
 * moment (or after a failed read) restores with no scale. The prices wait off screen, the save refuses
 * in the meantime, and they appear — parsed at the restored symbol's scale — the moment the table lands.
 */
test('a draft restored before the instruments arrive keeps its prices, and refuses to save without them', async ({ page }) => {
  await openADay(page, 'Restored before instruments')
  await page.getByRole('button', { name: '#plan' }).click()
  await pick(page, 'Symbol', 'XAUUSD')
  await box(page, 'Entry').fill('4394.12')
  await box(page, 'Stop').fill('4384.12')
  // Long enough for the debounced draft write to land (the drafts spec waits the same).
  await page.waitForTimeout(700)

  // Hold the instruments table back on the next load, until this test lets it through.
  let release: () => void = () => {}
  const released = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/accounts/*/instruments', async (route) => {
    await released
    await route.continue()
  })
  await page.reload()
  await page.getByRole('button', { name: '#plan' }).click()
  await expect(dialog(page).getByText(/Restored what you had unsaved/)).toBeVisible()

  // No table yet: no price box to show them in, and the save says why rather than dropping them.
  await page.keyboard.press('Control+Enter')
  await expect(dialog(page).getByText(NOTE, { exact: true })).toBeVisible()
  await expect(dialog(page)).toBeVisible()

  release()
  await expect(box(page, 'Entry')).toHaveValue('4394.12')
  await expect(box(page, 'Stop')).toHaveValue('4384.12')
  await expect(box(page, 'Entry')).toBeEnabled()
})
