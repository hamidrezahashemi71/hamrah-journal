import { expect, test, type Page } from '@playwright/test'

import SYNC_EN from '../client/features/day-sync/locale/en.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **While MetaTrader is read, the rows that are coming** (UX-1 item 5, D-370). The sync preview's read is held open, so
 * what shows in the meantime can be looked at: an outline shaped like sync rows, the words still there for a screen
 * reader, and — with reduced motion — standing still.
 */

async function holdTheRead(page: Page): Promise<() => void> {
  let release = (): void => undefined
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/terminal/day-sync*', async (route) => {
    await held
    await route.fulfill({ json: { connector_url: 'http://127.0.0.1:9', reading: { state: 'absent', reason: 'connector' } } })
  })
  return release
}

async function openTheSync(page: Page, name: string): Promise<() => void> {
  const accountId = await accountByApi(page, name, { risk_pct_max_bp: null, rr_min_hundredths: null })
  const release = await holdTheRead(page)
  await openDayOf(page, accountId, todayAndYesterday().today)
  await page.getByRole('button', { name: SYNC_EN.open }).click()
  return release
}

test('the sync preview shows three outlined rows while it reads, and says so to a screen reader', async ({ page }) => {
  const release = await openTheSync(page, 'Skeleton')
  const skeleton = page.locator('[data-skeleton="sync-rows"]')
  await expect(skeleton).toBeVisible()
  await expect(skeleton).toHaveAttribute('role', 'status')
  await expect(skeleton).toHaveAttribute('aria-busy', 'true')
  await expect(skeleton).toHaveText(SYNC_EN.reading)
  await expect(skeleton.locator('[aria-hidden="true"]')).toHaveCount(3)
  const moving = await skeleton.locator('span[class*="bar"]').first().evaluate((bar) => getComputedStyle(bar).animationName)
  expect(moving).not.toBe('none')

  release()
  await expect(skeleton).toHaveCount(0)
})

test('with reduced motion the outline stands still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const release = await openTheSync(page, 'Skeleton still')
  const bar = page.locator('[data-skeleton="sync-rows"] span[class*="bar"]').first()
  await expect(bar).toBeVisible()
  expect(await bar.evaluate((element) => getComputedStyle(element).animationName)).toBe('none')
  release()
})
