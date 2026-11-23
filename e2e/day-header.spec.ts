import { expect, test, type Page } from '@playwright/test'

import { dialogClosed, openADay } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **What stays on screen down a long day** (day 17 §1 and §4): the month row — with «وضعیت روز» folded, its one line;
 * open, the block scrolls away (UX-6A, D-809, owner's ruling) — and the day's own controls beneath — the picker that starts a card, and folding. Since WRAP-1 item 5 (owner's brief 2026-10-14)
 * the top bar — its reload, theme and language — sticks above them all, on every page.
 *
 * The day is made long enough to scroll, then scrolled. Positions are read from the browser, because "sticky" is
 * not a class that can be asserted: what matters is where the thing actually is after a scroll.
 */

// The month header — found by its sticky marker since HEADER-1 titled its tile with the account's name, not «Balance».
const header = (page: Page) => page.locator('header[data-sticky-bar]')
const topBar = (page: Page) => page.locator('[data-toolbar]')
const dayControls = (page: Page) => page.locator('[data-day-controls]')

async function aLongDay(page: Page, name: string): Promise<string> {
  await openADay(page, name)
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  for (let index = 0; index < 12; index += 1) {
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: `Card ${String(index + 1)}` })
  }
  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(12)
  return accountId
}

test('the top bar, the folded day status and the day’s controls stay on screen when the day is scrolled', async ({ page }) => {
  await aLongDay(page, 'Sticky day')
  // «وضعیت روز» folded (UX-6A, D-809): what sticks is the month and its one line — the balance is inside the fold.
  await page.getByRole('button', { name: 'Day status' }).click()
  await expect(page.locator('[data-day-status]')).toHaveAttribute('data-day-status', 'folded')

  const restingHeader = await header(page).boundingBox()
  expect(restingHeader, 'the header is laid out').not.toBeNull()

  await page.mouse.wheel(0, 2_000)
  await expect.poll(() => page.evaluate(() => window.scrollY), 'the page really scrolled').toBeGreaterThan(200)

  const scrolledBar = await topBar(page).boundingBox()
  const scrolledHeader = await header(page).boundingBox()
  const scrolledControls = await dayControls(page).boundingBox()
  if (scrolledBar === null || scrolledHeader === null || scrolledControls === null) throw new Error('not laid out after the scroll')

  expect(scrolledBar.y, 'the top bar stuck to the top').toBeLessThanOrEqual(1)
  expect(Math.abs(scrolledHeader.y - (scrolledBar.y + scrolledBar.height)), 'the month and its line directly beneath it').toBeLessThan(2)
  await expect(page.locator('[data-day-status-line]'), 'and the folded line is on screen').toBeInViewport()
  await expect(page.locator('[data-reload]'), 'and its reload is on screen').toBeInViewport()
  expect(
    Math.abs(scrolledControls.y - (scrolledHeader.y + scrolledHeader.height)),
    'and the day’s controls sit directly beneath it, not under it and not in a gap',
  ).toBeLessThan(2)

  // The picker is reachable without scrolling back: that is the whole point of the move.
  await expect(page.getByRole('button', { name: 'Note, shortcut 5' })).toBeInViewport()
})

test('open, «Day status» scrolls away with the day, and the day’s controls stick under the top bar', async ({ page }) => {
  await aLongDay(page, 'Open day status')
  await expect(page.locator('[data-day-status]')).toHaveAttribute('data-day-status', 'open')

  await page.mouse.wheel(0, 2_000)
  await expect.poll(() => page.evaluate(() => window.scrollY), 'the page really scrolled').toBeGreaterThan(200)

  const scrolledBar = await topBar(page).boundingBox()
  const scrolledControls = await dayControls(page).boundingBox()
  if (scrolledBar === null || scrolledControls === null) throw new Error('not laid out after the scroll')
  expect(scrolledBar.y, 'the top bar stuck to the top').toBeLessThanOrEqual(1)
  // Nothing tall sits over the cards (owner's ruling, D-809): the block is not on screen, the controls are under the bar.
  await expect(header(page), 'the open block scrolled away').not.toBeInViewport()
  expect(Math.abs(scrolledControls.y - (scrolledBar.y + scrolledBar.height)), 'the day’s controls directly beneath the top bar').toBeLessThan(2)
  await expect(page.getByRole('button', { name: 'Note, shortcut 5' })).toBeInViewport()
})

test('a card started from the header is still filed at the end of the day', async ({ page }) => {
  const accountId = await aLongDay(page, 'Header picker')

  await page.mouse.wheel(0, 2_000)
  await page.getByRole('button', { name: 'Note, shortcut 5' }).click()
  await page.getByLabel('Note', { exact: true }).fill('Written from the top')
  await page.getByRole('button', { name: 'Add Note' }).click()
  await dialogClosed(page)

  /*
   * **The control moved to the top; the card did not.** `sort_index` is still handed out at the end of the day
   * (`nextSortIndex`), exactly as it was when the picker sat at the bottom — where the control is and where the card
   * is filed are different things (day 17 §4).
   *
   * Asserted on the row rather than on the screen's last line, because the screen orders by `occurred_at` first
   * (D-026) and a card saved with a typed time of 12:03 legitimately sits before one written at 12:03:45. That is
   * the ordering rule, unchanged today, and not what this is about.
   */
  await expect(page.locator('ol > li')).toHaveCount(13)
  const day = await page.request.get(`/api/accounts/${accountId}/days/${todayAndYesterday().today}`)
  const cards = ((await day.json()) as { cards: { body: string; sort_index: number }[] }).cards
  const written = cards.find((card) => card.body === 'Written from the top')
  expect(written, 'the card was saved').toBeDefined()
  expect(
    written?.sort_index,
    'it has the last sort_index on the day, as the bottom bar’s cards always did',
  ).toBe(Math.max(...cards.map((card) => card.sort_index)))
})

test('at 1280 the day’s bar is one row; the picker’s digits are key tips, shown after N', async ({ page }) => {
  /*
   * UX-11 item 32 (D-1080): the bar is 566 px at 1280 — the picker without its digit boxes, the density group, «Filter»,
   * the order and the sync side by side. Measured by centres, since a kind button is a little taller than an icon.
   */
  await page.setViewportSize({ width: 1280, height: 720 })
  await aLongDay(page, 'One row')
  const controls = dayControls(page).locator(':scope > *')
  const centres = await controls.evaluateAll((elements) =>
    elements.filter((element) => element.getBoundingClientRect().height > 0).map((element) => {
      const box = element.getBoundingClientRect()
      return box.y + box.height / 2
    }),
  )
  expect(centres.length, 'the picker, density, filter, order and sync').toBeGreaterThanOrEqual(5)
  expect(Math.max(...centres) - Math.min(...centres), 'every control on one row').toBeLessThan(4)

  const tips = dayControls(page).locator('[data-new-card] kbd')
  await expect(tips.first(), 'a key tip takes no room at rest').toBeHidden()
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
  await page.keyboard.press('n')
  await expect(page.getByRole('button', { name: 'Analysis, shortcut 1' })).toBeFocused()
  await expect(tips, 'the digits, after N').toHaveText(['1', '2', '3', '4', '5'])
  for (const tip of await tips.all()) await expect(tip).toBeVisible()
})

test('the day tabs are not sticky — they scroll away, as the column’s reading measure requires', async ({ page }) => {
  await aLongDay(page, 'Tabs scroll')
  const tabs = page.getByRole('tablist', { name: 'Days' })
  const resting = await tabs.boundingBox()

  await page.mouse.wheel(0, 2_000)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200)
  const scrolled = await tabs.boundingBox()

  expect(resting, 'the strip is laid out').not.toBeNull()
  expect(scrolled?.y ?? 0, 'it moved up with the page rather than pinning').toBeLessThan(resting?.y ?? 0)
})
