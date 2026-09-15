import { expect, test, type Page } from '@playwright/test'

import { openADay } from './helpers.ts'

/**
 * **Before the RTL run: check the override really laid the app out right-to-left** (D-153).
 *
 * `e2e-rtl` seeds `hamrah.direction = rtl` and runs every English spec again. If the seed silently failed to
 * take effect — a renamed key, a storage origin that does not match, a `main.tsx` that stopped reading it —
 * the whole project would run left-to-right and pass, reporting an RTL number that was never RTL. That is
 * §7's banner exactly, so the precondition is an assertion and a failure stops the project.
 *
 * Two readers, because they disagree silently (D-145): `<html dir>` is what CSS mirrors from, and the day
 * strip's geometry is what Radix's own `dir` attribute decides. Language stays English — the specs select by
 * English text.
 */

const tabs = (page: Page) => page.getByRole('tablist', { name: 'Days' }).getByRole('tab')

test('the RTL run is really right-to-left, with English text', async ({ page }) => {
  await openADay(page, 'RTL precondition')

  const html = page.locator('html')
  await expect(html, 'the override set the document direction').toHaveAttribute('dir', 'rtl')
  await expect(html, 'the language stayed English, which every spec selects by').toHaveAttribute('lang', 'en')

  const [first, second] = await Promise.all([tabs(page).nth(0).boundingBox(), tabs(page).nth(1).boundingBox()])
  expect(first, 'day 1 is laid out').not.toBeNull()
  expect(second, 'day 2 is laid out').not.toBeNull()
  expect(first?.x ?? Number.NaN, 'Radix laid the strip out right-to-left too: day 1 is right of day 2').toBeGreaterThan(
    second?.x ?? Number.NaN,
  )
})
