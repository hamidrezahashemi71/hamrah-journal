import { expect, test, type Page } from '@playwright/test'

import { openADay } from './helpers.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **← / → move one day, and the sidebar is a drawer at phone width** (WRAP-1 items 6 and 7, owner's brief 2026-10-14).
 *
 * The keys follow the day tabs as they lie on screen (the plan dialog's ruling): the key pointing at the newer day
 * moves forward. Every spec also runs in a right-to-left document (`e2e-rtl`), where that key is ←, so the key is
 * chosen from the page's own direction rather than written in.
 */
const dayInUrl = (page: Page): string | null => new URL(page.url()).hash.match(/day=(\d{4}-\d{2}-\d{2})/)?.[1] ?? null
const keysOf = async (page: Page): Promise<{ forward: string; back: string }> =>
  (await page.evaluate(() => document.documentElement.dir)) === 'rtl' ? { forward: 'ArrowLeft', back: 'ArrowRight' } : { forward: 'ArrowRight', back: 'ArrowLeft' }

test('the arrow keys move one day back and forward', async ({ page }) => {
  await openADay(page, 'Arrow days')
  const { today, yesterday } = todayAndYesterday()
  const keys = await keysOf(page)
  // Nothing focused: the keys are the page's, not a control's (the account switcher's own arrows are its own).
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur() })

  await page.keyboard.press(keys.back)
  await expect.poll(() => dayInUrl(page)).toBe(yesterday)
  await page.keyboard.press(keys.forward)
  await expect.poll(() => dayInUrl(page)).toBe(today)
})

test('the arrow keys belong to a box being typed in', async ({ page }) => {
  await openADay(page, 'Arrow typing')
  const { today } = todayAndYesterday()
  const keys = await keysOf(page)

  await page.locator('[data-price-alert-open]').click()
  const price = page.getByRole('dialog').getByLabel('Price', { exact: true })
  await price.fill('3360')
  await page.keyboard.press(keys.back)
  await page.keyboard.press(keys.forward)
  expect(dayInUrl(page)).toBe(today)
  await expect(price).toHaveValue('3360')
})

test.describe('at phone width', () => {
  test.use({ viewport: { width: 390, height: 800 } })

  test('the sidebar opens as a drawer over the page, and closes on the backdrop, on Esc and on choosing an item', async ({ page }) => {
    await openADay(page, 'Phone drawer')
    const column = page.locator('[data-column]')
    const drawer = page.locator('[data-sidebar]')
    const backdrop = page.locator('[data-sidebar-backdrop]')
    const toggle = page.locator('[data-sidebar-toggle]')

    await expect(backdrop, 'closed on arrival').toHaveCount(0)
    expect((await column.boundingBox())?.width ?? 0, 'the page has the whole width').toBeGreaterThanOrEqual(388)

    await toggle.click()
    await expect(drawer).toBeInViewport()
    await expect(backdrop).toBeVisible()
    expect((await column.boundingBox())?.width ?? 0, 'the drawer takes none of the page’s width').toBeGreaterThanOrEqual(388)
    await backdrop.click()
    await expect(backdrop).toHaveCount(0)

    await toggle.click()
    await expect(backdrop).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(backdrop).toHaveCount(0)

    await toggle.click()
    await drawer.getByRole('link', { name: 'Settings' }).click()
    await expect(page).toHaveURL(/#\/settings\/account(\?|$)/)
    await expect(backdrop).toHaveCount(0)
  })

  test('the top bar and its reload stay on screen at phone width', async ({ page }) => {
    await openADay(page, 'Phone top bar')
    await page.mouse.wheel(0, 1_500)
    await expect(page.locator('[data-reload]')).toBeInViewport()
  })
})
