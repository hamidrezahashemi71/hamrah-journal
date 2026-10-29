import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **The sidebar** (UX-1 item 4, D-367): the account switcher at its top, then the journal, the accounts, the archived
 * accounts, MetaTrader, the calculator and the backups. Each item goes where it says and says where you are; the
 * switcher offers only accounts not archived; and at the minimum supported width (640px, D-368) nothing scrolls sideways.
 *
 * **UX-3:** the backups are a page of their own (`#/backups`, D-437), and the sidebar can be put away — it slides, it
 * does not slide for someone who asked for less motion, and the choice outlives a reload (D-438).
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

  // UX-6B (D-820): the backups are Settings' «پشتیبان»; the sidebar kept its own way in.
  await sidebar(page).getByRole('link', { name: 'Backup', exact: true }).click()
  await expect(page).toHaveURL(/#\/settings\/backup$/)
  await expect(sidebar(page).getByRole('link', { name: 'Backup', exact: true })).toHaveAttribute('aria-current', 'page')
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

  /** The toggle sits over the rail's foot, in either direction — never over the column (UX-3, D-438). */
  const toggle = await page.locator('[data-sidebar-toggle]').boundingBox()
  expect(toggle?.x ?? Number.NaN).toBeGreaterThanOrEqual(nav?.x ?? Number.NaN)
  expect((toggle?.x ?? Number.NaN) + (toggle?.width ?? Number.NaN)).toBeLessThanOrEqual((nav?.x ?? Number.NaN) + 160)
  const lastItem = await sidebar(page).getByRole('link', { name: 'Backup', exact: true }).boundingBox()
  expect(toggle?.y ?? Number.NaN, 'and under the last item, not on it').toBeGreaterThan((lastItem?.y ?? Number.NaN) + (lastItem?.height ?? Number.NaN))
})

test('the sidebar can be put away: it slides, the column takes the room, and the choice outlives a reload', async ({ page }) => {
  await page.goto('/#/accounts')
  const rail = page.locator('[data-rail]')
  const nav = page.locator('[data-sidebar]')
  const width = async (): Promise<number | undefined> => (await rail.boundingBox())?.width
  const columnRoom = async (): Promise<number> => page.locator('[data-column]').evaluate((column) => column.parentElement?.getBoundingClientRect().width ?? Number.NaN)

  await expect(rail).toHaveAttribute('data-rail', 'shown')
  expect(await width()).toBe(160)
  const viewport = page.viewportSize()?.width ?? Number.NaN

  // It slides — and does not, for someone who asked the system for less motion.
  const slide = (): Promise<string> => rail.evaluate((element) => getComputedStyle(element).transitionDuration)
  expect(await slide()).toBe('0.2s')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await slide()).toBe('0s')
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  const hide = page.getByRole('button', { name: 'Hide sidebar' })
  await expect(hide).toHaveAttribute('aria-expanded', 'true')
  await hide.click()
  await expect(rail).toHaveAttribute('data-rail', 'hidden')
  await expect.poll(width).toBe(0)
  // Put away, nothing in it can be tabbed to or read; and the page is as wide as the window, with no sideways scroll.
  await expect(nav).toHaveAttribute('inert', '')
  expect(await columnRoom()).toBe(viewport)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport)

  await page.reload()
  await expect(rail).toHaveAttribute('data-rail', 'hidden')
  expect(await width()).toBe(0)

  const show = page.getByRole('button', { name: 'Show sidebar' })
  await expect(show).toHaveAttribute('aria-expanded', 'false')
  await show.click()
  await expect(rail).toHaveAttribute('data-rail', 'shown')
  await expect.poll(width).toBe(160)
  await expect(nav).not.toHaveAttribute('inert', '')
  await expect(sidebar(page).getByRole('link', { name: 'Accounts', exact: true })).toBeVisible()

  await page.reload()
  await expect(rail).toHaveAttribute('data-rail', 'shown')
})
