import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { goldPlan, loss, patchAccount, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«آمار» — the statistics page, as he reaches it** (STATS-1A, D-893): from the sidebar to the account's report, its
 * blocks in the page's one order, the equity chart drawn left to right in both directions (this spec runs in the RTL
 * project too, D-153), and «ذخیرهٔ CSV» answering in a test run — where no folder dialog ever opens (D-899). The
 * figures themselves are held by the domain and route tests; this is the journey and the geometry.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const sidebar = (page: Page) => page.getByRole('navigation', { name: 'Journal navigation' })

async function seeded(page: Page, name: string): Promise<string> {
  const { today, yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  await patchAccount(page, accountId, { opened_on: yesterday })
  for (const day of [yesterday, today]) await postCard(page, { ...goldPlan(accountId, day, 439_000, 1), kind: 'TRADE' })
  await postCard(page, loss(accountId, yesterday, 2_000))
  await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 3_500, loss_minor: 0 })
  return accountId
}

test('the sidebar opens the account’s statistics, its blocks in the page’s order', async ({ page }, info) => {
  const accountId = await seeded(page, `Stats — journey ${info.project.name}`)
  await openDayOf(page, accountId, todayAndYesterday().today)
  await sidebar(page).getByRole('link', { name: 'Statistics', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`#/stats\\?account=${accountId}$`))
  await expect(sidebar(page).getByRole('link', { name: 'Statistics', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Plan execution' })).toBeVisible()
  const order = await page.locator('[data-stats-section]').evaluateAll((sections) => sections.map((section) => section.getAttribute('data-stats-section')))
  expect(order).toEqual([
    'execution', 'expectancy', 'rolling', 'plays', // STATS-1C group A (D-986)
    'jeff-2x2', 'skill-scores', 'equity', 'works', 'breakout-anticipation', 'move-capture', 'costs', 'mistakes', 'small', 'missed',
    'mechanical-vs-me', 'speed', 'exports',
  ])
})

test('the equity chart runs left to right in either direction, and «ذخیرهٔ CSV» answers without a dialog', async ({ page }, info) => {
  const accountId = await seeded(page, `Stats — chart ${info.project.name}`)
  const { today, yesterday } = todayAndYesterday()
  await page.goto(`/#/stats?account=${accountId}`)
  const chart = page.locator('[data-chart-ltr]')
  await expect(chart).toBeVisible()
  expect(await chart.evaluate((element) => getComputedStyle(element).direction)).toBe('ltr')
  const first = await page.locator(`[data-x-tick="${yesterday}"]`).boundingBox()
  const last = await page.locator(`[data-x-tick="${today}"]`).boundingBox()
  expect(first?.x ?? Number.NaN).toBeLessThan(last?.x ?? Number.NaN)

  await page.getByRole('button', { name: 'Save CSV' }).click()
  await expect(page.locator('[data-stats-answer]')).toHaveText('No folder chosen — nothing was written.')
})
