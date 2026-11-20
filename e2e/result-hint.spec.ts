import { expect, test } from '@playwright/test'

import { openADay } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **The #result form says which number it wants** (14f, D-223) — the net figure, not MetaTrader's gross `Profit`
 * column. Once on screen, under both boxes, and in each box's accessible description beside its format hint.
 */
test('both money boxes are described by the one net-figure sentence, and keep their format hint', async ({ page }) => {
  await openADay(page, 'Result hint')
  await newCardButton(page, 'RESULT').click()
  const dialog = page.getByRole('dialog')

  const sentence = 'The net figure — in MetaTrader, Profit + Commission + Fee + Swap from the same History row.'
  await expect(dialog.getByText(sentence, { exact: true })).toHaveCount(1)
  for (const label of ['Profit', 'Loss']) {
    const box = dialog.getByLabel(label, { exact: true })
    await expect(box).toHaveAccessibleDescription(/Up to two decimals, e\.g\. 125\.50/)
    await expect(box).toHaveAccessibleDescription(new RegExp(sentence.replace(/[.+]/g, '\\$&')))
  }
})
