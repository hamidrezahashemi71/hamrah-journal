import { expect, test, type Locator, type Page } from '@playwright/test'

import { shiftDay } from '../client/features/journal/month.ts'
import { localDay } from '../shared/time.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { loss, postCard } from './journal-api.ts'

/**
 * **«نقشهٔ عملکرد» — from one press above the calendar to a day** (HEATMAP-1, D-1232, D-1233): the real read of a real
 * journal, the colours, the keys as the grid lies on screen, one `Esc`, the eye, and 390 px, in both directions. That each
 * day is «کارنامهٔ روز»'s own count is `day-results.integration.test.ts`'s; the steps, the window and the words are
 * `client/features/journal/heatmap/`'s unit tests'.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const map = (page: Page): Locator => page.locator('[data-heatmap]')
const cell = (page: Page, day: string): Locator => page.locator(`[data-heat-day="${day}"]`)

/** $10,000.00; eight days ago −$60.00 (−0.60 %), yesterday +$248.50 of $9,940.00 (+2.50 %). */
async function openWithTwoDays(page: Page, name: string): Promise<{ accountId: string; today: string; won: string; lost: string }> {
  const today = localDay()
  const [won, lost] = [shiftDay(today, -1), shiftDay(today, -8)]
  const accountId = await accountByApi(page, name, NO_RULES)
  await postCard(page, loss(accountId, lost, 6_000))
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: won, profit_minor: 24_850, loss_minor: 0 })
  await openDayOf(page, accountId, today)
  return { accountId, today, won, lost }
}

test('one press opens it; each day wears its percent; the arrows move as it lies on screen, Enter goes to the day', async ({ page }) => {
  const { today, won, lost } = await openWithTwoDays(page, 'Heatmap keys')
  await page.locator('[data-heatmap-open]').click()
  await expect(cell(page, won)).toHaveAttribute('data-look', 'profit-5')
  await expect(cell(page, lost)).toHaveAttribute('data-look', 'loss-3')
  await expect(cell(page, today)).toHaveAttribute('data-look', 'none')
  await expect(cell(page, today)).toHaveAttribute('aria-current', 'date')
  const paint = (day: string): Promise<string> => cell(page, day).evaluate((one) => getComputedStyle(one).backgroundColor)
  expect(new Set([await paint(won), await paint(lost), await paint(today)]).size, 'three grounds').toBe(3)
  await expect(map(page).locator('[data-heat-figure="best"]')).toContainText('+2.50%')
  await expect(map(page).locator('[data-heat-figure="worst"]')).toContainText('−0.60%')

  // The first arrow comes to the page's day; then a day up, and a week back on whichever side the past lies.
  const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
  const back = rtl ? 'ArrowRight' : 'ArrowLeft'
  await page.keyboard.press(back)
  await expect(cell(page, today)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(cell(page, won)).toBeFocused()
  await expect(page.locator('[data-tooltip]')).toContainText('+2.50%')
  const [now, before] = [await cell(page, won).boundingBox(), await cell(page, lost).boundingBox()]
  if (now === null || before === null) throw new Error('both cells are drawn')
  expect(before.x < now.x, 'the past is at the start edge').toBe(!rtl)
  await page.keyboard.press(back)
  await expect(cell(page, lost)).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(map(page)).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/${lost.slice(0, 7)}\\?day=${lost}`))
})

test('one Esc closes it with a cell’s tooltip open, on the same day; six months back and forth; the eye hides the money alone', async ({ page }) => {
  const { today, won } = await openWithTwoDays(page, 'Heatmap eye')
  await page.locator('[data-balance-eye]').click()
  await page.locator('[data-heatmap-open]').click()
  await expect(map(page).locator('[data-heat-figure="net"] dd')).toHaveText('••••')
  await expect(map(page).locator('[data-heat-figure="best"]')).toContainText('+2.50%')

  const shown = await map(page).getAttribute('data-heatmap')
  await page.getByRole('button', { name: 'Previous 6 months' }).click()
  await expect(cell(page, won)).toHaveCount(0)
  await expect(map(page).locator('[data-heat-figure="best"] dd')).toHaveText('—')
  await page.getByRole('button', { name: 'Next 6 months' }).click()
  await expect(map(page)).toHaveAttribute('data-heatmap', String(shown))
  await expect(cell(page, won)).toHaveAttribute('data-look', 'profit-5')

  await cell(page, won).focus()
  await expect(page.locator('[data-tooltip]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(map(page)).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`day=${today}`))
  await expect(page.locator('[data-heatmap-open]')).toBeFocused()
})

test('at 390 px the grid scrolls inside the dialog, today in sight, and the page does not', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { today } = await openWithTwoDays(page, 'Heatmap narrow')
  await page.locator('[data-heatmap-open]').click()
  await expect(cell(page, today)).toBeInViewport({ ratio: 1 })
  const measured = await page.locator('[data-heat-grid]').evaluate((grid) => {
    const box = grid.parentElement
    const dialog = grid.closest('dialog')
    if (box === null || dialog === null) throw new Error('the grid is in its box, in the dialog')
    return { scrolls: box.scrollWidth > box.clientWidth, dialog: dialog.scrollWidth - dialog.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth, right: dialog.getBoundingClientRect().right }
  })
  expect(measured.scrolls, 'the grid scrolls').toBe(true)
  expect(measured.dialog, 'the dialog does not').toBeLessThanOrEqual(0)
  expect(measured.page, 'nor the page').toBeLessThanOrEqual(0)
  expect(measured.right).toBeLessThanOrEqual(390)
})
