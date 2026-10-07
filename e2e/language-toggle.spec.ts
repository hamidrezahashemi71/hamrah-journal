import { expect, test } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'

/**
 * **The language control changes the language, the direction and the words — and changes them back** (12b-3).
 *
 * Seeds English with **no direction override**, in both projects: the control's job is to move the direction with
 * the language, and `e2e-rtl`'s override would pin it (D-153). The key comes from `language.ts`, so the seed
 * cannot drift from what the app reads.
 *
 * Every assertion reads the document after the reload the control causes — the mode is checked where it changed,
 * not assumed from the click (§7's third standing rule).
 *
 * **The words are asserted before the attributes, in both halves.** `index.html` ships `lang="fa" dir="rtl"` so a
 * cold load does not flash left to right (D-145), so during the reload the document reads Farsi before `main.tsx`
 * has run — whatever was stored. The first cut asserted the attributes first, and its red-proof found it: a control
 * that reloaded without writing passed both Farsi attribute checks and failed only on the words (12b-3). The words
 * cannot be satisfied by the cold-load default; the attributes after them then check the settled document.
 */
test.use({
  storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }] }] },
})

test('choosing فارسی turns the app Farsi and right-to-left, and English turns it back', async ({ page }) => {
  await page.goto('/#/accounts')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('lang', 'en')
  await expect(html).toHaveAttribute('dir', 'ltr')

  const english = page.getByRole('group', { name: 'Language' })
  await expect(english.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
  await english.getByRole('button', { name: 'فارسی' }).click()

  const farsi = page.getByRole('group', { name: 'زبان' })
  await expect(farsi.getByRole('button', { name: 'فارسی' }), 'the choice was stored: after the reload the words are Farsi').toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText('حساب‌ها', { exact: true }).first()).toBeVisible()
  await expect(html, 'the language').toHaveAttribute('lang', 'fa')
  await expect(html, 'and the direction with it').toHaveAttribute('dir', 'rtl')

  await farsi.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'English' }), 'and back').toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(html).toHaveAttribute('lang', 'en')
  await expect(html).toHaveAttribute('dir', 'ltr')
})
