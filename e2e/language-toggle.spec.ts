import { expect, test } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { openADay } from './helpers.ts'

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
 *
 * **UX-3 (D-441): the control is one compact select.** Closed it shows the language's code, `EN` or `FA`; open, each
 * language in its own script, carrying its own `lang`, and no flag — a flag names a country, not a language. The
 * claims above are unchanged; only what is pressed changed.
 */
test.use({
  storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS] }] },
})

/*
 * One test until FLAKY-3 (D-1010), split at its "and": its after-reload reads failed on a slow machine (a 5-s wait),
 * though it ran at 14 of its 30 s. The second half starts where the first ends, from Farsi stored — the same seed with the
 * other value — so each reload it asserts is still one the control caused.
 */
test('choosing فارسی turns the app Farsi and right-to-left', async ({ page }) => {
  await page.goto('/#/accounts')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('lang', 'en')
  await expect(html).toHaveAttribute('dir', 'ltr')

  // Closed: the code of the language in force, and not its name.
  const english = page.getByRole('combobox', { name: 'Language' })
  await expect(english).toHaveAttribute('data-language', 'en')
  await expect(english.locator('[data-language-code]')).toHaveText('EN')
  await expect(english).not.toContainText('English')

  // Open: each language named in its own script, with its own `lang`, the current one marked — and no flag.
  await english.click()
  const list = page.getByRole('listbox')
  await expect(list.getByRole('option')).toHaveText(['فارسی', 'English'])
  await expect(list.getByRole('option', { name: 'فارسی' })).toHaveAttribute('lang', 'fa')
  await expect(list.getByRole('option', { name: 'English' })).toHaveAttribute('lang', 'en')
  await expect(list.getByRole('option', { name: 'English' })).toHaveAttribute('aria-selected', 'true')
  await expect(list.locator('img, svg')).toHaveCount(0)
  await list.getByRole('option', { name: 'فارسی' }).click()

  const farsi = page.getByRole('combobox', { name: 'زبان' })
  await expect(farsi.locator('[data-language-code]'), 'the choice was stored: after the reload the words are Farsi').toHaveText('FA')
  await expect(page.getByText('حساب‌ها', { exact: true }).first()).toBeVisible()
  await expect(html, 'the language').toHaveAttribute('lang', 'fa')
  await expect(html, 'and the direction with it').toHaveAttribute('dir', 'rtl')
})

test.describe('from Farsi stored', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] },
  })

  test('choosing English turns it back', async ({ page }) => {
    await page.goto('/#/accounts')
    const html = page.locator('html')
    const farsi = page.getByRole('combobox', { name: 'زبان' })
    await expect(farsi.locator('[data-language-code]')).toHaveText('FA')

    await farsi.click()
    await expect(page.getByRole('listbox').getByRole('option', { name: 'فارسی' })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('listbox').getByRole('option', { name: 'English' }).click()
    await expect(page.getByRole('combobox', { name: 'Language' }).locator('[data-language-code]'), 'and back').toHaveText('EN')
    await expect(html).toHaveAttribute('lang', 'en')
    await expect(html).toHaveAttribute('dir', 'ltr')
  })
})

/** `N` and `1` are the journal's own keys (UX rule 2). A key pressed into an open list belongs to the list. */
test('with the language list open, the journal’s shortcut keys start no card', async ({ page }) => {
  await openADay(page, 'Language keys')

  // The key does something here when no list is open — or the rest of this test proves nothing.
  await page.keyboard.press('1')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('combobox', { name: 'Language' }).click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('1')
  await page.keyboard.press('n')
  await expect(page.getByRole('listbox'), 'the list is still what has the keys').toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // `N` moves the focus to the kind picker; here it stayed in the list. (Asked of the DOM: while a list is open the
  // rest of the page is hidden from the accessibility tree, so the picker cannot be found by its role.)
  expect(await page.evaluate(() => document.activeElement?.closest('[role="listbox"]') !== null)).toBe(true)
  await expect(page.locator('html'), 'and no key chose a language').toHaveAttribute('lang', 'en')
})
