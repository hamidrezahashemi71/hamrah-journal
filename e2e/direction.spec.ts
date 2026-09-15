import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY, type Language } from '../client/app/language.ts'
import { openADay } from './helpers.ts'

/**
 * **One preference sets the direction of the whole app** — `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §5, §7.
 *
 * The rest of the suite is pinned to English in `playwright.config.ts`; these override it. Nothing is
 * translated yet (12b), so this is the plumbing with English text: the document's `dir`, the stylesheet
 * mirroring from it, and Radix reading the same value.
 *
 * **The arrow key is the assertion that matters.** CSS mirrors from `<html dir>` on its own, but Radix
 * decides which arrow means "next" from its `DirectionProvider`, whose default is `ltr` and which says
 * nothing when it is not given a value. A layout that mirrors while the keys do not is exactly the seam
 * that fails silently, so it is asserted by behaviour rather than by an attribute. Selection only: whether
 * focus follows it is `day-tabs.spec.ts`'s question, and asking it here too would let a B1 failure pass
 * itself off as a direction one.
 */

/** Must match `baseURL` in `playwright.config.ts` — localStorage is seeded per origin. */
const ORIGIN = 'http://127.0.0.1:5173'

const preferring = (language: Language) => ({
  storageState: { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: language }] }] },
})

const tabs = (page: Page) => page.getByRole('tablist', { name: 'Days' }).getByRole('tab')

async function leftEdges(page: Page): Promise<{ first: number; second: number }> {
  const [first, second] = await Promise.all([tabs(page).nth(0).boundingBox(), tabs(page).nth(1).boundingBox()])
  expect(first, 'day 1 is laid out').not.toBeNull()
  expect(second, 'day 2 is laid out').not.toBeNull()
  return { first: first?.x ?? Number.NaN, second: second?.x ?? Number.NaN }
}

/** The kind accent on the picker button — `border-inline-start`, so it is the leading edge either way. */
async function accentSide(page: Page): Promise<'left' | 'right'> {
  return page.getByRole('button', { name: '#analysis, shortcut 1' }).evaluate((button) => {
    const style = getComputedStyle(button)
    return style.borderRightWidth === '2px' && style.borderLeftWidth !== '2px' ? 'right' : 'left'
  })
}

test.describe('in Farsi', () => {
  test.use(preferring('fa'))

  test('the app is right-to-left, the strip starts at the right, and ← is the next day', async ({ page }) => {
    await openADay(page, 'Direction fa')

    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')

    const { first, second } = await leftEdges(page)
    expect(first, 'day 1 sits to the right of day 2').toBeGreaterThan(second)
    expect(await accentSide(page), 'the kind accent is on the leading edge, which is the right').toBe('right')

    await tabs(page).first().click()
    await expect(tabs(page).first()).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowLeft')
    await expect(tabs(page).nth(1), 'ArrowLeft moved to the next day').toHaveAttribute('aria-selected', 'true')
  })
})

test.describe('in English', () => {
  test.use(preferring('en'))

  test('the app is left-to-right, the strip starts at the left, and → is the next day', async ({ page }) => {
    await openADay(page, 'Direction en')

    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    const { first, second } = await leftEdges(page)
    expect(first, 'day 1 sits to the left of day 2').toBeLessThan(second)
    expect(await accentSide(page), 'the kind accent is on the leading edge, which is the left').toBe('left')

    await tabs(page).first().click()
    await expect(tabs(page).first()).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('ArrowRight')
    await expect(tabs(page).nth(1), 'ArrowRight moved to the next day').toHaveAttribute('aria-selected', 'true')
  })
})
