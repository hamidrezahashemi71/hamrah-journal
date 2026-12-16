import { expect, test, type Locator, type Page } from '@playwright/test'

import { SIDEBAR_STORAGE_KEY } from '../client/app/sidebar/sidebarShown.ts'
import { COLUMNS_KEY } from '../client/features/side-column/columnsMemory.ts'
import { localDay } from '../shared/time.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **The day page's three columns, hidden and shown by his press** (COL-HIDE-1, D-1205, D-1206; his words of 2026-12-15
 * 17:00). Which columns are drawn for a choice at a width is `columns.test.ts`'s; this is the screen, in both directions
 * (the two projects): the columns that remain take the whole width and never overlap, nothing scrolls sideways, the
 * choice outlives a reload, the focus moves to the strip and back, the last column he left shown stays, and on a phone
 * the day alone is drawn whatever is stored. The simulator's window keeps its own choice (`columnsMemory.test.ts`).
 */
const ROOM = 280
const STRIP = 32
const GAPS = 20

const column = (page: Page): Locator => page.locator('[data-column]')
const start = (page: Page): Locator => page.locator('[data-start-column]')
const side = (page: Page): Locator => page.locator('[data-side-column]')
const head = (page: Page, name: string): Locator => page.locator(`[data-column-head="${name}"]`)
const strip = (page: Page, name: string): Locator => page.locator(`[data-column-strip="${name}"]`)

async function boxOf(locator: Locator): Promise<{ x: number; width: number }> {
  const box = await locator.boundingBox()
  if (box === null) throw new Error('drawn')
  return box
}

/** The page's own width beside the rail, and no sideways scroll. */
async function room(page: Page): Promise<{ width: number; rail: number }> {
  const measured = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
    rail: document.querySelector('[data-rail]')?.getBoundingClientRect().width ?? 0,
  }))
  expect(measured.scroll, 'nothing scrolls sideways').toBeLessThanOrEqual(measured.client)
  return { width: measured.client - Math.round(measured.rail), rail: Math.round(measured.rail) }
}

/** Nothing drawn over the day: the start column before it, the side column after it, in the page's direction. */
async function besideTheDay(page: Page): Promise<void> {
  const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
  const day = await boxOf(column(page))
  if (await start(page).count() > 0) {
    const before = await boxOf(start(page))
    if (rtl) expect(before.x).toBeGreaterThanOrEqual(day.x + day.width - 0.5)
    else expect(before.x + before.width).toBeLessThanOrEqual(day.x + 0.5)
  }
  if (await side(page).count() > 0) {
    const after = await boxOf(side(page))
    if (rtl) expect(after.x + after.width).toBeLessThanOrEqual(day.x + 0.5)
    else expect(after.x).toBeGreaterThanOrEqual(day.x + day.width - 0.5)
  }
}

async function today(page: Page, name: string, railAway: boolean): Promise<{ accountId: string; day: string }> {
  const accountId = await accountByApi(page, name, { risk_pct_max_bp: null, rr_min_hundredths: null })
  const day = localDay()
  await openDayOf(page, accountId, day)
  await page.evaluate(([sidebar, away]) => { window.localStorage.setItem(sidebar, away ? 'hidden' : 'shown') }, [SIDEBAR_STORAGE_KEY, railAway] as const)
  await openDayOf(page, accountId, day)
  return { accountId, day }
}

test('at 1280 with the rail away: each column hides and comes back, the others take the whole width, kept over a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await today(page, 'Columns 1280', true)
  await expect(page.locator('[data-column-head]')).toHaveCount(3)
  await expect(start(page)).toBeVisible()
  await expect(side(page)).toBeVisible()

  // The side hidden: its strip at the window's edge, the focus on it; the clock keeps its room, the day takes the rest.
  await head(page, 'side').click()
  await expect(strip(page, 'side')).toBeFocused()
  await expect(side(page)).toHaveCount(0)
  let { width } = await room(page)
  expect((await boxOf(column(page))).width).toBeCloseTo(width - ROOM - STRIP, 0)
  expect((await boxOf(start(page))).width).toBeCloseTo(ROOM - GAPS, 0)
  await besideTheDay(page)

  // Kept over a reload; then shown again, the focus back on its control.
  await page.reload()
  await expect(strip(page, 'side')).toBeVisible()
  await expect(side(page)).toHaveCount(0)
  await strip(page, 'side').click()
  await expect(head(page, 'side')).toBeFocused()
  await expect(page.locator('[data-column-strip]')).toHaveCount(0)
  expect((await boxOf(column(page))).width).toBeLessThanOrEqual(600)

  // The clock hidden: the mirror.
  await head(page, 'clock').click()
  await expect(strip(page, 'clock')).toBeFocused()
  await expect(start(page)).toHaveCount(0)
  ;({ width } = await room(page))
  expect((await boxOf(column(page))).width).toBeCloseTo(width - STRIP - ROOM, 0)
  await besideTheDay(page)
  await strip(page, 'clock').click()
  await expect(head(page, 'clock')).toBeFocused()

  // The day hidden: its column is its strip, nothing of the day drawn; the clock and the side share the width.
  await head(page, 'day').click()
  await expect(strip(page, 'day')).toBeFocused()
  await expect(newCardButton(page, 'PLAN')).toBeHidden()
  ;({ width } = await room(page))
  expect((await boxOf(column(page))).width).toBeCloseTo(STRIP, 0)
  const share = Math.floor((width - STRIP) / 2)
  expect((await boxOf(start(page))).width).toBeCloseTo(share - GAPS, 0)
  expect((await boxOf(side(page))).width).toBeCloseTo(width - STRIP - share - GAPS, 0)
  await besideTheDay(page)

  // Two hidden: the last he left shown keeps its control, disabled, and a press changes nothing.
  await head(page, 'clock').click()
  await expect(head(page, 'side')).toHaveAttribute('aria-disabled', 'true')
  // Playwright's click waits for an aria-disabled control to be enabled: the press is the keyboard's, and a forced click.
  await head(page, 'side').press('Enter')
  await head(page, 'side').click({ force: true })
  await expect(side(page)).toBeVisible()
  await expect(page.locator('[data-column-strip]')).toHaveCount(2)
  await room(page)

  // Everything back: the page as it was.
  await strip(page, 'day').click()
  await strip(page, 'clock').click()
  await expect(page.locator('[data-column-strip]')).toHaveCount(0)
  expect((await boxOf(column(page))).width).toBeLessThanOrEqual(600)
  expect(await page.evaluate((key) => window.localStorage.getItem(key), COLUMNS_KEY)).toBe('[]')
})

test('at 1280 with the rail: the day’s control alone; the day hidden, the clock and the side are drawn in its place', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await today(page, 'Columns rail', false)
  await expect(page.locator('[data-column-head]')).toHaveCount(1)
  await expect(start(page)).toHaveCount(0)
  await expect(side(page)).toHaveCount(0)

  await head(page, 'day').click()
  await expect(strip(page, 'day')).toBeFocused()
  const { width } = await room(page)
  const share = Math.floor((width - STRIP) / 2)
  expect((await boxOf(start(page))).width).toBeCloseTo(share - GAPS, 0)
  expect((await boxOf(side(page))).width).toBeCloseTo(width - STRIP - share - GAPS, 0)
  await besideTheDay(page)

  // `N` brings the day back and puts the focus on the picker, as on any day.
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
  await page.keyboard.press('n')
  await expect(page.getByRole('button', { name: 'Analysis, shortcut 1' })).toBeFocused()
  await expect(page.locator('[data-column-strip]')).toHaveCount(0)
  await expect(start(page)).toHaveCount(0)
})

test('at 1440 with the rail: the side hidden is a narrow width to every reader — the sessions come into the header', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await today(page, 'Columns sessions', false)
  await expect(side(page).locator('[data-sessions-box]')).toBeVisible()
  await expect(page.locator('[data-header-row="sessions"]')).toHaveCount(0)
  await head(page, 'side').click()
  await expect(page.locator('[data-header-row="sessions"]')).toBeVisible()
  await strip(page, 'side').click()
  await expect(page.locator('[data-header-row="sessions"]')).toHaveCount(0)
})

test('at 390, a phone: the day alone whatever is stored — no control, no strip, nothing sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { accountId, day } = await today(page, 'Columns phone', false)
  await page.evaluate((key) => { window.localStorage.setItem(key, '["day","side"]') }, COLUMNS_KEY)
  await openDayOf(page, accountId, day)
  await expect(page.locator('[data-column-head]')).toHaveCount(0)
  await expect(page.locator('[data-column-strip]')).toHaveCount(0)
  await expect(newCardButton(page, 'PLAN')).toBeVisible()
  await room(page)
})
