import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { NewsDay, NewsDayEvent } from '../shared/news/news-days.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **A news day, read at a glance** (WRAP-2 item 2, D-565, D-567).
 *
 * **What is stubbed, said plainly.** The calendar is the recorder EA's file in MetaTrader's Common folder, and a test
 * run must never write there — it is his real terminal's folder. So the **news-days read** is answered in the browser
 * with what the server would say; that the server reads the file, the account's currencies, the releases he set aside
 * and the measured clock into that answer is `server/http/news-day-routes.integration.test.ts`'s. What this proves is
 * the screen: the badge and its count, no mark on an unknown day, the border on a news day only, the strip at his time.
 */
type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }] }] }
test.use({ storageState: FARSI })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

/** A release at his `HH:MM`, the broker's clock 30 minutes behind it. */
const release = (day: string, value_id: string, name: string, hhmm: string): NewsDayEvent => ({
  value_id, name, code: name.toLowerCase(), currency: 'USD', ignored: false, at: `${day}T${hhmm}:00+03:30`,
  at_broker_unix: Date.parse(`${day}T${hhmm}:00Z`) / 1000 - 1_800,
})

async function answerNews(page: Page, days: (from: string) => Record<string, NewsDay>): Promise<void> {
  await page.route('**/api/news-days/**', (route: Route) => {
    const from = new URL(route.request().url()).searchParams.get('from') ?? ''
    return route.fulfill({ json: { days: days(from) } })
  })
}

const panel = (page: Page) => page.getByRole('tabpanel')
const tabOf = (page: Page, day: string) => page.locator(`[role="tab"][id$="-trigger-${day}"]`)

test('a news day says «خبر ×2» beside its date, marks its tab, and lists the releases in the tooltip at his time first', async ({ page }) => {
  const { today } = todayAndYesterday()
  await answerNews(page, () => ({ [today]: { state: 'known', events: [release(today, '1', 'CPI', '16:00'), release(today, '2', 'Retail Sales', '16:00')] } }))
  const accountId = await accountByApi(page, 'News day', NO_RULES)
  await openDayOf(page, accountId, today)

  const badge = panel(page).locator('[data-news-badge]')
  await expect(badge).toHaveText('خبر ×2')
  await expect(badge).toHaveAttribute('title', /^16:00 CPI \(USD\) — 15:30 ساعت بروکر\n16:00 Retail Sales \(USD\) — 15:30 ساعت بروکر$/)
  await expect(tabOf(page, today)).toHaveAttribute('data-news-day', '2')
})

test('a day whose calendar is unknown carries no badge, no tab mark, no border and no strip', async ({ page }) => {
  const { today } = todayAndYesterday()
  await answerNews(page, () => ({ [today]: { state: 'unknown' } }))
  const accountId = await accountByApi(page, 'Unknown calendar', NO_RULES)
  await openDayOf(page, accountId, today)

  await expect(panel(page).locator('[data-news-badge]')).toHaveCount(0)
  await expect(page.locator('[role="tab"][data-news-day]')).toHaveCount(0)
  await expect(panel(page)).not.toHaveAttribute('data-news-day')
  await expect(page.locator('[data-news-plan]')).toHaveCount(0)
})

test('the 2 px amber top edge is on the news day’s view only', async ({ page }) => {
  const { today, yesterday } = todayAndYesterday()
  await answerNews(page, () => ({ [today]: { state: 'known', events: [release(today, '1', 'CPI', '16:00')] }, [yesterday]: { state: 'known', events: [] } }))
  const accountId = await accountByApi(page, 'News border', NO_RULES)

  await openDayOf(page, accountId, today)
  await expect(panel(page)).toHaveAttribute('data-news-day', '')
  await expect(panel(page)).toHaveCSS('border-top-width', '2px')

  await openDayOf(page, accountId, yesterday)
  await expect(panel(page)).not.toHaveAttribute('data-news-day')
  await expect(panel(page)).toHaveCSS('border-top-width', '0px')
})

test('«برنامهٔ خبر» under the balance says each release at his time and when to be flat or at breakeven', async ({ page }) => {
  const { today } = todayAndYesterday()
  await answerNews(page, () => ({ [today]: { state: 'known', events: [release(today, '1', 'CPI', '16:00')] } }))
  const accountId = await accountByApi(page, 'News plan', NO_RULES)
  await openDayOf(page, accountId, today)

  const strip = page.locator('header[data-sticky-bar] [data-news-plan]')
  await expect(strip).toContainText('برنامهٔ خبر')
  await expect(strip.locator('[data-news-plan-line]')).toHaveText(['CPI · 16:00 · 15:45 ببند یا سربه‌سر'])
})
