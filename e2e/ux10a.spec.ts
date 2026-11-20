import { expect, test, type Page } from '@playwright/test'

import { openADay } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **UX-10A's two items a component test cannot hold** (his brief of 2026-11-17, D-1015): the back icon is a move between
 * pages and a turn on an RTL page (item 5); «نمایش روی چارت» is a place on the card, beside the ★ (item 9). Both
 * projects run it, so both directions.
 */
const back = (page: Page) => page.locator('[data-back]')

test('«Back» heads every bar but the journal’s: one step back after a move inside the app, else the journal — turned over on an RTL page', async ({ page }) => {
  await openADay(page, 'Back')
  const accountId = accountOnPage(page)
  const journal = page.url()
  await expect(back(page), 'the journal has none').toHaveCount(0)

  await page.evaluate(() => { window.location.hash = '#/lessons' })
  await expect(back(page)).toBeVisible()
  await expect(back(page)).toHaveAccessibleName('Back')
  // An arrow to the start edge: drawn for a left-to-right page, turned over on a right-to-left one.
  const rtl = await page.evaluate(() => getComputedStyle(document.documentElement).direction === 'rtl')
  await expect(back(page).locator('svg g[transform]')).toHaveCount(rtl ? 1 : 0)
  await back(page).click()
  await expect(page).toHaveURL(journal)
  await expect(back(page)).toHaveCount(0)

  // Two pages on, then a reload: the tab's steps start again, so back goes to the journal — not to the lessons the
  // browser still holds behind it (scope-warden's cut: in memory), and never out of the app.
  await page.evaluate(() => { window.location.hash = '#/lessons' })
  await page.evaluate(() => { window.location.hash = '#/stats' })
  await page.reload()
  await back(page).click()
  await expect(page).toHaveURL(new RegExp(`#/accounts/${accountId}/`))
  await expect(back(page)).toHaveCount(0)
})

test('«Show on chart» sits beside an open plan’s ★ — on from its first save (item 28), one press turns it off, and the «…» holds it no longer', async ({ page }) => {
  await openADay(page, 'Chart icon')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const plan = await postCard(page, goldPlan(accountId, today, 439_000, 10))
  const note = await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Not a plan.' })
  await page.reload()

  const row = page.locator(`li[data-card-id="${plan.id}"]`)
  const icon = row.locator('[data-chart-lines]')
  // A new plan is on the chart from its first save (UX-11 item 28, D-1051 — the journal's switch, on as shipped).
  await expect(icon).toHaveAttribute('data-chart-lines', 'on')
  await expect(icon).toHaveAttribute('aria-pressed', 'true')
  await expect(icon).toHaveAccessibleName('Show on chart')
  await expect(page.locator(`li[data-card-id="${note.id}"] [data-chart-lines]`), 'a #note has nothing to draw').toHaveCount(0)

  // Beside the ★, on its line — and at the ★'s size: the plan's header no taller than the note's (UX rule 9; an `sm`
  // button there grew every open plan's header, measured on OPT-0's 30-card day).
  const [star, mark] = [await row.locator('[data-card-star]').boundingBox(), await icon.boundingBox()]
  if (star === null || mark === null) throw new Error('the ★ or the chart icon is not laid out')
  expect(Math.abs(star.y + star.height / 2 - (mark.y + mark.height / 2))).toBeLessThan(2)
  expect(mark.height).toBeLessThanOrEqual(star.height + 1)
  const chipDrop = async (id: string): Promise<number> => page.locator(`li[data-card-id="${id}"]`).evaluate((li) => {
    const chip = li.querySelector('[data-card-chip]')
    if (chip === null) throw new Error('a card without its chip')
    return chip.getBoundingClientRect().top - li.getBoundingClientRect().top
  })
  expect(Math.abs((await chipDrop(plan.id)) - (await chipDrop(note.id))), 'the plan’s chip sits where the note’s does').toBeLessThanOrEqual(1)

  await icon.click()
  await expect(icon).toHaveAttribute('aria-pressed', 'false')
  await page.reload()
  await expect(icon, 'the server holds it').toHaveAttribute('data-chart-lines', 'off')

  await row.locator('[data-card-chip]').hover()
  await row.locator('[data-card-menu]').click()
  await expect(page.locator('[data-card-menu-content]')).toBeVisible()
  await expect(page.locator('[data-card-menu-content]').getByText('Show on chart')).toHaveCount(0)
})
