import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { THEME_STORAGE_KEY } from '../client/app/theme.ts'
import { openADay, tokenColour } from './helpers.ts'

/**
 * **The second theme, and the two preferences he could not find** — PHASE4 spec §4 and §5 (13b).
 *
 * Runs in both direction projects, like every other spec. It does **not** run the whole suite a third time in
 * light: a theme is custom properties and nothing else, so no behaviour can differ by it, and a third project
 * would cost ~3.5 minutes a run to assert the same green twice. What can differ is what is *painted* and what
 * is *stored*, which is what this asks.
 *
 * **The painted colour is compared with the token, not with a hex written here.** A literal would pass just as
 * well against a stylesheet that had stopped being applied at all, and it would be a second copy of the
 * palette — the thing `tokens.css` exists to prevent. The probe below reads the token off `:root` and lets the
 * browser normalise both sides, so the assertion is "the page is painted the palette it claims".
 *
 * **UX-3 (D-441): the theme is one icon button**, drawing the theme in force — a moon while dark, a sun while light, two
 * candles while «طلوع». **Since THEME-1 (D-1023) it opens a menu of the three** (his ruling): named «ظاهر» / Theme, the
 * one in force ticked. The language beside it is one compact select.
 */

const paintedPage = async (page: Page): Promise<string> =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor)

/**
 * The mark's hollow bar — the one part of the logo that disappears if its stroke does not follow the theme. Found by the
 * mark's own marker: the page's first `<rect>` is an icon's since the sidebar's tools (UX-11 item 24, BATCH 1's gate).
 */
const markStroke = async (page: Page): Promise<string> =>
  page.locator('[data-logo] rect').first().evaluate((rect) => getComputedStyle(rect).stroke)

const themeOf = (page: Page) => page.locator('html')

test.describe('the theme', () => {
  test('follows the operating system until he chooses, on both settings', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/#/accounts')
    await expect(themeOf(page), 'a light machine gets the light palette with nothing stored').toHaveAttribute('data-theme', 'light')
    expect(await paintedPage(page), 'the page is painted the palette it claims').toBe(await tokenColour(page, '--bg-page'))
    const onLight = await markStroke(page)

    await page.emulateMedia({ colorScheme: 'dark' })
    await page.reload()
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark')
    expect(await paintedPage(page)).toBe(await tokenColour(page, '--bg-page'))

    // The mark is a stroke and a fill; on the wrong ground the stroke vanishes, which is the whole reason
    // `Mark.tsx` is inline rather than an <img> of `brand/logo.svg`.
    expect(await markStroke(page), "the mark's stroke follows the theme").not.toBe(onLight)
    expect(await markStroke(page)).toBe(await tokenColour(page, '--mark-stroke'))
  })

  test('a choice from the menu overrides the machine and survives a reload — «طلوع» among them', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/#/accounts')
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark')
    const darkGround = await paintedPage(page)

    // One button, named for what it holds, drawing the theme in force — the moon, and only the moon.
    const menu = page.getByRole('button', { name: 'Theme', exact: true })
    await expect(menu, 'the icon is the theme in force').toHaveAttribute('data-theme-icon', 'moon')
    await expect(menu.locator('svg')).toHaveCount(1)
    await expect(menu).toHaveAttribute('aria-haspopup', 'menu')

    // The three themes, the one in force ticked; a pick applies where he stands, with no reload.
    await menu.click()
    await expect(page.getByRole('menuitemradio')).toHaveCount(3)
    await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('menuitemradio', { name: 'Light' }).click()
    await expect(themeOf(page), 'it switches where it stands, with no reload').toHaveAttribute('data-theme', 'light')
    expect(await paintedPage(page)).toBe(await tokenColour(page, '--bg-page'))
    await expect(menu, 'light shows the sun').toHaveAttribute('data-theme-icon', 'sun')

    // «طلوع» — his chart's palette, chosen only by hand: painted its own ground, not dark's under another name.
    await menu.click()
    await page.getByRole('menuitemradio', { name: 'Sunrise' }).click()
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'sunrise')
    await expect(menu, '«طلوع» shows the candles').toHaveAttribute('data-theme-icon', 'candles')
    expect(await paintedPage(page), 'the page is painted the palette it claims').toBe(await tokenColour(page, '--bg-page'))
    expect(await paintedPage(page), 'and that palette is its own').not.toBe(darkGround)

    await page.reload()
    await expect(themeOf(page), 'the choice was stored, and outranks a machine still asking for dark').toHaveAttribute(
      'data-theme',
      'sunrise',
    )
    expect(await page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY)).toBe('sunrise')
    expect(await paintedPage(page)).not.toBe(darkGround)

    // And the same menu takes it back.
    await menu.click()
    await expect(page.getByRole('menuitemradio', { name: 'Sunrise' })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('menuitemradio', { name: 'Dark' }).click()
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark')
    expect(await page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY)).toBe('dark')
    await expect(menu).toHaveAttribute('data-theme-icon', 'moon')
  })
})

test.describe('both preferences sit in the toolbar', () => {
  /**
   * **On the accounts screen too, and that is not a detail.** With no accounts yet the app lands here, so a
   * pair that lived only in the journal's toolbar would be unreachable on a first run — in Farsi, by default.
   */
  test('on the accounts screen, where a first run lands', async ({ page }) => {
    await page.goto('/#/accounts')
    await expect(page.getByRole('button', { name: 'Theme', exact: true })).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible()
  })

  test('and in the journal, beside that screen’s own actions', async ({ page }) => {
    await openADay(page, 'Theme toolbar')
    await expect(page.getByRole('button', { name: 'Theme', exact: true })).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Accounts' })).toBeVisible()
  })

  /**
   * **They leave it in a narrow window** (UX-14 item 2, the owner's ruling of 2026-12-14, D-1182): at `LEAVES_AT` and under, the
   * bar cannot hold them beside the magnifier. One pixel wider they stand where they were; Settings offers both throughout.
   */
  test('but leave it in a narrow window, where Settings still offers both', async ({ page }) => {
    const LEAVES_AT = 760
    const pair = [page.locator('[data-theme-menu]'), page.locator('[data-toolbar] [data-language]')]
    const overflow = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    await page.setViewportSize({ width: LEAVES_AT + 1, height: 800 })
    await openADay(page, 'Narrow toolbar')
    for (const press of pair) await expect(press, 'one pixel wider: in the bar').toBeInViewport({ ratio: 1 })
    expect(await overflow(), 'the bar holds them there').toBeLessThanOrEqual(0)

    for (const width of [LEAVES_AT, 390]) {
      await page.setViewportSize({ width, height: 800 })
      for (const press of pair) await expect(press, `gone at ${String(width)}`).toBeHidden()
      for (const kept of ['[data-search-open]', '[data-reload]']) await expect(page.locator(kept), `${kept} whole at ${String(width)}`).toBeInViewport({ ratio: 1 })
      expect(await overflow(), `no sideways scroll at ${String(width)}`).toBeLessThanOrEqual(0)
    }

    await page.goto('/#/settings/journal')
    await expect(page.locator('[data-theme-settings]')).toBeVisible()
    await expect(page.locator('[data-language-settings]')).toBeVisible()
  })
})

/** The moved words exist in Farsi too — the owner reads the screen itself, but the group names are mechanical. */
test.describe('in Farsi', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] },
  })

  test('the pair is named in Farsi, and the menu names the three themes', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/#/accounts')
    const menu = page.getByRole('button', { name: 'ظاهر', exact: true })
    await expect(page.getByRole('combobox', { name: 'زبان' }).locator('[data-language-code]')).toHaveText('FA')

    await menu.click()
    for (const name of ['تیره', 'روشن', 'طلوع']) await expect(page.getByRole('menuitemradio', { name, exact: true })).toBeVisible()
    await page.getByRole('menuitemradio', { name: 'طلوع', exact: true }).click()
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'sunrise')
  })
})
