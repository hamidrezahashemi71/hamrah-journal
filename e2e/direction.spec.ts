import { expect, test, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY, type Language } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { localDay } from '../shared/time.ts'
import { openADay } from './helpers.ts'

/**
 * **One preference sets the direction of the whole app** — `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §5, §7.
 *
 * The rest of the suite is pinned to English in `playwright.config.ts`; these override it. The document's
 * `dir`, the stylesheet mirroring from it, and Radix reading the same value.
 *
 * **The arrow key is the assertion that matters.** CSS mirrors from `<html dir>` on its own, but Radix
 * decides which arrow means "next" from its `DirectionProvider`, whose default is `ltr` and which says
 * nothing when it is not given a value. A layout that mirrors while the keys do not is exactly the seam
 * that fails silently, so it is asserted by behaviour rather than by an attribute. Selection only: whether
 * focus follows it is `day-tabs.spec.ts`'s question, and asking it here too would let a B1 failure pass
 * itself off as a direction one.
 *
 * **Elements are found by role and hashtag, not by their words** (12b-2). From 12b-2 the Farsi case shows
 * Farsi — the strip is `روزها`, the picker's name `#analysis، میانبر 1` — and this spec is about direction,
 * not wording. Each describe block names its own direction and presses its own arrow on purpose (D-156).
 */

/** Must match `baseURL` in `playwright.config.ts` — localStorage is seeded per origin. */
const ORIGIN = WEB_ORIGIN

const preferring = (language: Language) => ({
  storageState: { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: language }, ...HARNESS_PINS] }] },
})

/** The day strip — the page's one tablist, whatever its accessible name is in this language. */
const tabs = (page: Page) => page.getByRole('tablist').getByRole('tab')

async function leftEdges(page: Page): Promise<{ first: number; second: number }> {
  const [first, second] = await Promise.all([tabs(page).nth(0).boundingBox(), tabs(page).nth(1).boundingBox()])
  expect(first, 'day 1 is laid out').not.toBeNull()
  expect(second, 'day 2 is laid out').not.toBeNull()
  return { first: first?.x ?? Number.NaN, second: second?.x ?? Number.NaN }
}

/** The kind accent on the picker button — `border-inline-start`, so it is the leading edge either way. */
async function accentSide(page: Page): Promise<'left' | 'right'> {
  return page.getByRole('button', { name: /^#analysis/ }).evaluate((button) => {
    const style = getComputedStyle(button)
    return style.borderRightWidth === '2px' && style.borderLeftWidth !== '2px' ? 'right' : 'left'
  })
}

/**
 * **A fresh account's day, reached without reading the accounts screen** (12b-3, D-175). `openADay` drives that
 * screen by its English words, which it no longer shows under `fa` — and this spec asks about direction, not
 * wording. The account is created through the API the form posts to, and the page opened at its day.
 */
async function openADayByApi(page: Page, name: string): Promise<void> {
  const today = localDay()
  const response = await page.request.post('/api/accounts', {
    data: {
      name,
      account_type: 'PROP',
      broker: 'FTMO',
      currency: 'USD',
      opened_on: today,
      initial_balance_minor: 1_000_000,
      risk_pct_max_bp: null,
      rr_min_hundredths: null,
    },
  })
  expect(response.ok(), 'the account was created').toBe(true)
  const { id } = (await response.json()) as { id: string }
  await page.goto(`/#/accounts/${id}/${today.slice(0, 7)}?day=${today}`)
  // Enabled, not merely visible — D-090. The name matches `#analysis، میانبر 1` too.
  await expect(page.getByRole('button', { name: '#analysis' })).toBeEnabled()
}

test.describe('in Farsi', () => {
  test.use(preferring('fa'))

  test('the app is right-to-left, the strip starts at the right, and ← is the next day', async ({ page }) => {
    await openADayByApi(page, 'Direction fa')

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

  /**
   * **The Select menu opens on the leading edge, which in Farsi is the right** (13b-2).
   *
   * Radix takes direction from the `DirectionProvider` in `main.tsx` and not from `<html dir>`, so a
   * menu can open on the wrong side while every attribute on the page says right-to-left — the same
   * seam that made 12a's tab strip mirror correctly while its arrow keys did not (D-145). Asserted by
   * geometry, in Farsi, because it is the kind of thing only a person sees.
   *
   * The trailing edges are compared: `align="start"` puts the menu's start edge on the trigger's, and
   * in a right-to-left page that edge is the right-hand one.
   */
  test('a Select opens on the leading edge, which here is the right', async ({ page }) => {
    await openADayByApi(page, 'Direction fa select')
    await page.getByRole('button', { name: '#plan' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    // By its Farsi label — this screen is Farsi, and the point is the direction, not the wording.
    const symbol = dialog.getByLabel('نماد', { exact: true })
    await symbol.click()
    const menu = page.getByRole('listbox')
    await expect(menu, 'the menu is open').toBeVisible()

    const [trigger, list] = await Promise.all([symbol.boundingBox(), menu.boundingBox()])
    expect(trigger, 'the Symbol box is laid out').not.toBeNull()
    expect(list, 'the menu is laid out').not.toBeNull()

    const triggerEnd = (trigger?.x ?? Number.NaN) + (trigger?.width ?? 0)
    const listEnd = (list?.x ?? Number.NaN) + (list?.width ?? 0)
    expect(
      Math.abs(triggerEnd - listEnd),
      'the menu is aligned to the right edge of the box it came from',
    ).toBeLessThan(4)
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
