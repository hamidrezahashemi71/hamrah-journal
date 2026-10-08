import { expect, test } from '@playwright/test'

import { pick } from './form-cases.ts'
import { blur, dialogClosed, openADay } from './helpers.ts'

/**
 * **The scratch calculator answers "what size?" and saves nothing.** Part 4 §18.
 *
 * The arithmetic is `shared/risk.ts`'s, held by its hand-computed table; this spec holds what that
 * table cannot: the key opens it, a typed account size really is the denominator, and closing leaves
 * the journal exactly as it was.
 */
test('C opens a calculator that sizes a position, follows the account size, and writes nothing', async ({ page }) => {
  await openADay(page, 'Scratch calculator')
  await blur(page)
  await page.keyboard.press('c')

  const dialog = page.getByRole('dialog')
  const box = (label: string) => dialog.getByLabel(label, { exact: true })
  await expect(dialog.getByRole('heading', { name: 'Position size' })).toBeVisible()

  // Starts from the account's derived balance — and, with two instruments, on none of them (D-305).
  await expect(box('Account size')).toHaveValue('10000.00')
  // 11d, A5: the account size is the denominator that gives Risk % its meaning, not a property of the
  // position — so it sits with the risk. And its hint says what the box really accepts: `20000` is fine.
  await expect(dialog.getByRole('group', { name: 'Risk and size' }).getByLabel('Account size', { exact: true })).toBeVisible()
  await expect(box('Account size')).toHaveAccessibleDescription(/^Up to two decimals/)
  // Symbol is a Radix control from 13b-2, and reports its value as `data-value` rather than `.value`.
  // **Day 22 changed this claim.** It asserted XAUUSD here — the journal's alphabetical guess. It now
  // asserts the box starts empty with the prices inert, and that HE picks gold (D-273, D-305, D-306).
  await expect(box('Symbol')).not.toHaveAttribute('data-value', /./)
  await expect(box('Entry')).toBeDisabled()
  await pick(page, 'Symbol', 'XAUUSD')
  await expect(box('Symbol')).toHaveAttribute('data-value', 'XAUUSD')

  await box('Entry').fill('4394.12')
  await box('Stop').fill('4389.12')
  const volume = box('Volume (lots)')
  await expect(volume).not.toHaveValue('')
  const sizedAtTenThousand = await volume.inputValue()

  // A what-if: a different account, the same 1.00% — so a different size, without touching a price.
  await box('Account size').fill('20000.00')
  await expect(volume).not.toHaveValue(sizedAtTenThousand)
  await expect(box('Risk %')).toHaveValue('1.00')

  // The owner's 19,900 screenshot (11d, A4): the boxes hold what he asked for — 1.00%, which is 199.00 —
  // and the read-out is the one place that reports what 0.19 lot really risks. Worked by hand in
  // `client/features/cards/risk/texts.test.ts`.
  await box('Account size').fill('19900.00')
  await box('Stop').fill('4384.12')
  await expect(box('Risk %')).toHaveValue('1.00')
  await expect(box('Risk amount')).toHaveValue('199.00')
  await expect(volume).toHaveValue('0.19')
  await expect(dialog.getByText('190.00 USD · 0.95%')).toBeVisible()

  await page.keyboard.press('Escape')
  await dialogClosed(page)

  // Nothing was written: no card on the day, no plan in the strip.
  await expect(page.locator('ol > li')).toHaveCount(0)
  await expect(page.getByRole('region', { name: /^Open plans/ }).getByText(/^Nothing open/)).toBeVisible()

  // And nothing was kept: it opens clean.
  await blur(page)
  await page.keyboard.press('c')
  await expect(page.getByRole('dialog').getByLabel('Entry', { exact: true })).toHaveValue('')
})
