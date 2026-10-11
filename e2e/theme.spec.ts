import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { THEME_STORAGE_KEY } from '../client/app/theme.ts'
import { openADay } from './helpers.ts'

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
 * **UX-3 (D-441): the theme is one icon button** — a moon while dark, a sun while light, only the one in force — whose
 * name and tooltip say what a press does. The language beside it is one compact select.
 */

/** What the browser computes for a token, normalised the same way a painted colour is. */
async function tokenColour(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement('span')
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    document.body.append(probe)
    const painted = getComputedStyle(probe).color
    probe.remove()
    return painted
  }, token)
}

const paintedPage = async (page: Page): Promise<string> =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor)

/** The mark's hollow bar — the one part of the logo that disappears if its stroke does not follow the theme. */
const markStroke = async (page: Page): Promise<string> =>
  page.locator('svg rect').first().evaluate((rect) => getComputedStyle(rect).stroke)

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

  test('a choice overrides the machine and survives a reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/#/accounts')
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark')

    // Dark shows the moon, and only the moon; the button is named, and tipped, for what a press does.
    const toLight = page.getByRole('button', { name: 'Switch to light theme' })
    await expect(toLight, 'the icon is the theme in force').toHaveAttribute('data-theme-icon', 'moon')
    await expect(toLight.locator('svg')).toHaveCount(1)
    await expect(toLight).toHaveAttribute('title', 'Switch to light theme')
    await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toHaveCount(0)

    await toLight.click()
    await expect(themeOf(page), 'it switches where it stands, with no reload').toHaveAttribute('data-theme', 'light')
    expect(await paintedPage(page)).toBe(await tokenColour(page, '--bg-page'))
    const toDark = page.getByRole('button', { name: 'Switch to dark theme' })
    await expect(toDark, 'light shows the sun, and only the sun').toHaveAttribute('data-theme-icon', 'sun')
    await expect(toDark.locator('svg')).toHaveCount(1)
    await expect(toDark).toHaveAttribute('title', 'Switch to dark theme')
    await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveCount(0)

    await page.reload()
    await expect(themeOf(page), 'the choice was stored, and outranks a machine still asking for dark').toHaveAttribute(
      'data-theme',
      'light',
    )
    expect(await page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY)).toBe('light')

    // And the same button takes it back.
    await page.getByRole('button', { name: 'Switch to dark theme' }).click()
    await expect(themeOf(page)).toHaveAttribute('data-theme', 'dark')
    expect(await page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY)).toBe('dark')
    await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute('data-theme-icon', 'moon')
  })
})

test.describe('both preferences sit in the toolbar', () => {
  /**
   * **On the accounts screen too, and that is not a detail.** With no accounts yet the app lands here, so a
   * pair that lived only in the journal's toolbar would be unreachable on a first run — in Farsi, by default.
   */
  test('on the accounts screen, where a first run lands', async ({ page }) => {
    await page.goto('/#/accounts')
    await expect(page.getByRole('button', { name: /^Switch to (light|dark) theme$/ })).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible()
  })

  test('and in the journal, beside that screen’s own actions', async ({ page }) => {
    await openADay(page, 'Theme toolbar')
    await expect(page.getByRole('button', { name: /^Switch to (light|dark) theme$/ })).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Accounts' })).toBeVisible()
  })
})

/** The moved words exist in Farsi too — the owner reads the screen itself, but the group names are mechanical. */
test.describe('in Farsi', () => {
  test.use({
    storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }] }] },
  })

  test('the pair is named in Farsi, the tooltip with it, and the name follows the theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/#/accounts')
    const toLight = page.getByRole('button', { name: 'تغییر به ظاهر روشن' })
    await expect(toLight).toHaveAttribute('title', 'تغییر به ظاهر روشن')
    await expect(page.getByRole('combobox', { name: 'زبان' }).locator('[data-language-code]')).toHaveText('FA')

    await toLight.click()
    await expect(page.getByRole('button', { name: 'تغییر به ظاهر تیره' })).toHaveAttribute('title', 'تغییر به ظاهر تیره')
    await expect(page.getByRole('button', { name: 'تغییر به ظاهر روشن' })).toHaveCount(0)
  })
})
