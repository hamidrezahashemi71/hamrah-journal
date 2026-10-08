import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **The sidebar** (UX-1 item 4, D-367): the account switcher at its top, then the journal, the accounts, the archived
 * accounts, MetaTrader, the calculator and the backups. Each item goes where it says and says where you are; the
 * switcher offers only accounts not archived; and at the minimum supported width (640px, D-368) nothing scrolls sideways.
 */

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Journal navigation' })
const switcher = (page: Page) => page.locator('#account-switcher')

test('the switcher opens another account’s journal, and offers no archived one', async ({ page }, info) => {
  const tag = info.project.name
  const first = await accountByApi(page, `Sidebar — first ${tag}`, NO_RULES)
  const second = await accountByApi(page, `Sidebar — second ${tag}`, NO_RULES)
  const archived = await accountByApi(page, `Sidebar — archived ${tag}`, NO_RULES)
  expect((await page.request.post(`/api/accounts/${archived}/archive`)).ok()).toBe(true)
  await openDayOf(page, first, todayAndYesterday().today)

  await expect(switcher(page)).toHaveAttribute('data-value', first)
  await expect(sidebar(page).getByRole('link', { name: 'Journal', exact: true })).toHaveAttribute('aria-current', 'page')

  await switcher(page).click()
  await expect(page.getByRole('option', { name: `Sidebar — archived ${tag}` })).toHaveCount(0)
  await page.getByRole('option', { name: `Sidebar — second ${tag}` }).click()
  await expect(page).toHaveURL(new RegExp(`#/accounts/${second}/`))
  await expect(switcher(page)).toHaveAttribute('data-value', second)
})

test('each item goes where it says, and marks where you are', async ({ page }) => {
  const accountId = await accountByApi(page, 'Sidebar — items', NO_RULES)
  await openDayOf(page, accountId, todayAndYesterday().today)

  await sidebar(page).getByRole('link', { name: 'Accounts', exact: true }).click()
  await expect(page).toHaveURL(/#\/accounts$/)
  await expect(sidebar(page).getByRole('link', { name: 'Accounts', exact: true })).toHaveAttribute('aria-current', 'page')

  await sidebar(page).getByRole('link', { name: 'Archived accounts', exact: true }).click()
  await expect(page).toHaveURL(/#\/archived$/)
  await expect(sidebar(page).getByRole('link', { name: 'Archived accounts', exact: true })).toHaveAttribute('aria-current', 'page')

  await sidebar(page).getByRole('link', { name: 'MetaTrader', exact: true }).click()
  await expect(page).toHaveURL(/#\/terminal$/)

  /** The calculator sizes against a journal's balance: off a journal it is offered but not pressable. */
  await expect(sidebar(page).getByRole('button', { name: 'Position size' })).toBeDisabled()

  await sidebar(page).getByRole('link', { name: 'Backup', exact: true }).click()
  await expect(page).toHaveURL(/#\/accounts\?backups$/)
  await expect(page.locator('[data-backup-panel]')).toHaveAttribute('data-backup-panel', 'open')

  await sidebar(page).getByRole('link', { name: 'Journal', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/accounts/${accountId}/`))
  await sidebar(page).getByRole('button', { name: 'Position size' }).click()
  await expect(page.getByRole('dialog', { name: 'Position size' })).toBeVisible()
})

test('at the minimum width, 640px, nothing scrolls sideways and the column keeps its room', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 720 })
  const accountId = await accountByApi(page, 'Sidebar — narrow', NO_RULES)
  await openDayOf(page, accountId, todayAndYesterday().today)

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640)
  const nav = await sidebar(page).boundingBox()
  const day = await page.locator('[data-day-controls]').boundingBox()
  expect(nav?.width).toBe(160)
  /** 640 − the 160px rail = a 480px column; the day's bar sits inside its padding. */
  expect(day?.width ?? 0).toBeGreaterThanOrEqual(440)
})
