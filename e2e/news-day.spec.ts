import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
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
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }
test.use({ storageState: FARSI })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
/** His zone, so the line names «تهران» whichever machine runs this (WRAP-3-LIVE item 2). */
test.use({ timezoneId: 'Asia/Tehran' })

/** A release at his `HH:MM`, the broker's clock 30 minutes behind it. */
const release = (day: string, value_id: string, name: string, hhmm: string): NewsDayEvent => ({
  value_id, name, code: name.toLowerCase(), currency: 'USD', ignored: false, importance: 'HIGH', at: `${day}T${hhmm}:00+03:30`,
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

// Since BUG-2 (D-569) the strip's row is always there: on an unknown day it says so, in place of the plan.
test('a day whose calendar is unknown carries no badge, no tab mark and no border, and its strip says the calendar is unavailable', async ({ page }) => {
  const { today } = todayAndYesterday()
  await answerNews(page, () => ({ [today]: { state: 'unknown' } }))
  const accountId = await accountByApi(page, 'Unknown calendar', NO_RULES)
  await openDayOf(page, accountId, today)

  await expect(panel(page).locator('[data-news-badge]')).toHaveCount(0)
  await expect(page.locator('[role="tab"][data-news-day]')).toHaveCount(0)
  await expect(panel(page)).not.toHaveAttribute('data-news-day')
  await expect(page.locator('header[data-sticky-bar] [data-news-plan]')).toHaveAttribute('data-news-plan', 'unknown')
  await expect(page.locator('header[data-sticky-bar] [data-news-plan]')).toHaveText('تقویم خبر در دسترس نیست')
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

test('«برنامهٔ خبر» under the balance says each release at the broker’s time and his, how long until it, and when to be flat or at breakeven', async ({ page }) => {
  const { today } = todayAndYesterday()
  // The first live day, 2026-10-27 at 15:52 his time: the line the owner asked for (WRAP-3-LIVE item 2).
  await page.clock.setFixedTime(new Date(`${today}T15:52:00+03:30`))
  await answerNews(page, () => ({ [today]: { state: 'known', events: [release(today, '1', 'CPI', '16:00')] } }))
  const accountId = await accountByApi(page, 'News plan', NO_RULES)
  await openDayOf(page, accountId, today)

  const strip = page.locator('header[data-sticky-bar] [data-news-plan]')
  await expect(strip).toContainText('برنامهٔ خبر')
  await expect(strip.locator('[data-news-plan-next]')).toHaveText('CPI · 15:30 بروکر · 16:00 تهران · 8 دقیقه دیگر · 15:45 ببند یا سربه‌سر')
  await expect(strip.locator('[data-news-plan-toggle]')).toHaveCount(0)
})

/**
 * BUG-1 (D-568): with one release the strip was short enough to sit in the tile's flex row and collide with it. It is
 * always its own full-width line under the tile, at phone width and at desktop.
 */
for (const width of [390, 1280]) {
  test.describe(`at ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('one release: the strip is a full-width block under the balance tile, never beside it', async ({ page }) => {
      const { today } = todayAndYesterday()
      await answerNews(page, () => ({ [today]: { state: 'known', events: [release(today, '1', 'CPI', '16:00')] } }))
      const accountId = await accountByApi(page, `News strip ${String(width)}`, NO_RULES)
      await openDayOf(page, accountId, today)

      const header = page.locator('header[data-sticky-bar]')
      const strip = header.locator('[data-news-plan]')
      await expect(strip).toBeVisible()
      const tile = await header.locator('[data-balance-tile]').boundingBox()
      const box = await strip.boundingBox()
      const content = await header.evaluate((el) => {
        const style = getComputedStyle(el)
        return el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      })
      expect(box?.y ?? -1).toBeGreaterThanOrEqual((tile?.y ?? Infinity) + (tile?.height ?? 0) - 1)
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(0.95 * content)
    })
  })
}

test('six releases: collapsed to the next one with «و 5 رویداد دیگر», opened grouped by minute', async ({ page }) => {
  const { today } = todayAndYesterday()
  await page.clock.setFixedTime(new Date(`${today}T12:00:00+03:30`))
  const names = ['Retail Sales', 'Core Retail Sales', 'PPI', 'Philly Fed', 'Initial Jobless Claims']
  const events = [...names.map((name, i) => release(today, String(i + 1), name, '16:00')), release(today, '6', 'EIA Crude Oil Stocks Change', '18:30')]
  await answerNews(page, () => ({ [today]: { state: 'known', events } }))
  const accountId = await accountByApi(page, 'News six', NO_RULES)
  await openDayOf(page, accountId, today)

  const strip = page.locator('header[data-sticky-bar] [data-news-plan]')
  await expect(strip.locator('[data-news-plan-next]')).toHaveText('Retail Sales · 15:30 بروکر · 16:00 تهران · 240 دقیقه دیگر · 15:45 ببند یا سربه‌سر')
  await expect(strip.locator('[data-news-plan-line]')).toHaveCount(0)
  const toggle = strip.locator('[data-news-plan-toggle]')
  await expect(toggle).toHaveText('و 5 رویداد دیگر')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(strip.locator('[data-news-plan-line]')).toHaveText([
    '16:00 · Retail Sales، Core Retail Sales، PPI، Philly Fed، Initial Jobless Claims',
    '18:30 · EIA Crude Oil Stocks Change',
  ])
})
