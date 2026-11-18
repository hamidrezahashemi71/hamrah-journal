import { expect, test, type Page } from '@playwright/test'

import { openADay } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **UX-10B's geometry and its one cross-process path** (D-1018, D-1019): what a component test cannot hold. The day's
 * twelve-column table scrolls inside its own frame and never the page, at a phone's width and in both directions; the
 * fold reads nothing until it is opened; and the re-check's row costs the header nothing until he asks. Both projects run
 * it. This journal cannot hold a closed trade (`stats.spec.ts`), so the report's rows are the page's to draw from a
 * fulfilled read.
 */
const PHONE = { width: 390, height: 800 }

const ROW = {
  card_id: 'trade-1', journal_day: '2026-11-18', occurred_at: '2026-11-18T10:42:00+03:30', setup: null,
  figure: { net_minor: 94_200, r_hundredths: 200, r_n: 1 }, plan_adherence: 'YES', rr_hundredths: 200, symbol: 'XAUUSD', direction: 'LONG',
  entry: '4024.58', stop: '4020.00', target: '4033.74', swap_minor: -1_234, commission_minor: -7_000, closed_day: '2026-11-18',
}
const PROPOSAL = { id: '00000000-0000-4000-8000-0000000000e1', account_id: '00000000-0000-4000-8000-0000000000e2', broker_day: '2026-11-18', symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 102, computed_at: '2026-11-18T10:00:04+03:30' }
const READING = { ok: true, symbol: 'XAUUSD', label: 'DOWN', ratio_bp: -7_100, move_atr_hundredths: 840, m5_bars: 102, through: '14:00', measured_at: '2026-11-18T15:32:30+03:30' }

const pageOverflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('the day’s closed trades: folded, read only once opened, and twelve columns scroll inside their own frame', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await openADay(page, 'Day trades')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  await expect(page.locator('[data-day-trades]'), 'a day with no trade has no fold').toHaveCount(0)

  await postCard(page, { ...goldPlan(accountId, today, 439_000, 1), kind: 'TRADE' })
  const reads: string[] = []
  await page.route('**/api/stats/accounts/**', async (route) => {
    reads.push(route.request().url())
    await route.fulfill({ json: { trades: [ROW], currency: 'USD' } })
  })
  await page.reload()

  const fold = page.locator('[data-day-trades]')
  await expect(fold).toBeVisible()
  await expect(fold).not.toHaveAttribute('open')
  expect(reads, 'nothing is read while it is folded').toEqual([])

  await fold.locator('summary').click()
  const frame = fold.locator('[data-trade-scroll]')
  await expect(frame.locator('tr[data-trade="trade-1"]')).toBeVisible()
  // What is read, not how many times: StrictMode runs the effect twice on the dev server (`terminal.spec.ts`).
  expect(reads.length).toBeGreaterThan(0)
  for (const read of reads) expect(read, 'only this day, through «آمار»’s own read').toContain(`?from=${today}&to=${today}`)

  const { scrolls, wider } = await frame.evaluate((element) => ({ scrolls: element.scrollWidth > element.clientWidth, wider: element.clientWidth > window.innerWidth }))
  expect(scrolls, 'twelve columns are wider than a phone').toBe(true)
  expect(wider, 'the frame stays inside the window').toBe(false)
  expect(await pageOverflow(page), 'the page itself never scrolls sideways').toBeLessThanOrEqual(0)
})

test('«Re-check the structure»: nothing until he asks, a row of its own, and the server’s refusal said in words', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await openADay(page, 'Re-check')
  await page.route(/\/api\/day-context\/accounts\/[^/]+\/(?:today|days\/[^/]+)$/, async (route) => {
    if (route.request().method() !== 'GET') { await route.continue(); return }
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json() as object), proposal: PROPOSAL } })
  })
  let measured = 0
  await page.route('**/api/day-context/accounts/*/days/*/recheck', async (route) => {
    measured += 1
    await route.fulfill({ json: READING })
  })
  await page.reload()

  const press = page.locator('[data-context-recheck-press]')
  await expect(press).toBeVisible()
  await expect(press).toHaveAccessibleName('Re-check the structure')
  expect(measured, 'no read until he asks').toBe(0)
  const header = page.locator('[data-header-row="context"]')
  const before = await header.boundingBox()
  await expect(page.locator('[data-context-recheck]')).toHaveCount(0)

  await press.click()
  const row = page.locator('[data-context-recheck="DOWN"]')
  await expect(row).toContainText('not a forecast')
  expect(measured).toBe(1)
  expect(await pageOverflow(page), 'the row wraps; the page never scrolls sideways').toBeLessThanOrEqual(0)

  // The journal's own server answers the adoption: this account is watched by no guard, so nothing is written and it says why.
  await row.locator('[data-context-recheck-accept]').click()
  await expect(page.locator('[data-context-recheck="NOT_WATCHED"]')).toContainText('The guard is not watching this account.')
  await expect(page.locator('[data-day-context]')).toHaveAttribute('data-day-context', 'UNSET')

  await page.locator('[data-context-recheck-close]').click()
  await expect(page.locator('[data-context-recheck]')).toHaveCount(0)
  const after = await header.boundingBox()
  expect(after?.height, 'closed, the header is as tall as it was').toBe(before?.height)
})
