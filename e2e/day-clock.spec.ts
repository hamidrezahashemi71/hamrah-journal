import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { SIDEBAR_STORAGE_KEY } from '../client/app/sidebar/sidebarShown.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import { BrokerClockNowSchema } from '../shared/schemas/broker-clock-now.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **The day's clock at the top of the start column** (CLOCK-1 C3a–C3b, D-1168, D-1170; his rulings of 2026-11-23 and 2026-11-25).
 *
 * **What is stubbed and what is real** — `guard-box.spec.ts`'s arrangement: a test run starts no guard and measures no broker
 * clock, so the clock-notice answer's `clock` is answered in the browser — built through `BrokerClockNowSchema`, so it cannot
 * drift from the server's — and the guard's status the same way, so «آخرین خواندن از متاتریدر» stands under the clock. The
 * page's time is fixed: his 11:39:37 (+03:30) is 08:09:37 UTC, the broker's 10:09:37 at +120. What the face shows at each
 * offset is `reading.test.ts`'s and how it is drawn `day-clock.test.ts`'s; this is the screen — where the clock stands, on
 * which side, and when it is drawn at all.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const WIDE = { width: 1440, height: 900 }

const startColumn = (page: Page): Locator => page.locator('[data-start-column]')
const clock = (page: Page): Locator => startColumn(page).locator('[data-day-clock]')

const watching = (accountId: string, day: string): GuardStatus => ({
  state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T11:39:30+03:30`, broker_day: day, trades: null,
  unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000,
  reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false }, open_positions: 0,
})

/** An account whose broker clock is +120, measured today; the guard watching it; the page at his 11:39:37 today. */
async function clockDay(page: Page, name: string): Promise<{ accountId: string; today: string }> {
  const { today } = todayAndYesterday()
  await page.clock.setFixedTime(new Date(`${today}T11:39:37+03:30`))
  const accountId = await accountByApi(page, name, NO_RULES)
  const answer = BrokerClockNowSchema.parse({ account_id: accountId, state: 'stored', broker: 'Test Broker', offset_minutes: 120, measured_day: today })
  await page.route('**/api/accounts/*/clock-notice', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    return route.fulfill({ json: { changes: [], clock: answer } })
  })
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({
    json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: watching(accountId, today) },
  }))
  return { accountId, today }
}

test('at 1440 with the rail: the clock at the top of the start column, the last read directly under it — beside the day, on its inline-start side', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await clockDay(page, 'Clock 1440')
  await openDayOf(page, accountId, today)

  await expect(clock(page)).toHaveAttribute('data-day-clock', 'broker')
  await expect(clock(page).locator('[data-clock-face]')).toHaveAttribute('data-clock-time', '10:09')
  await expect(clock(page).locator('[data-clock-caption]')).toHaveText('Test Broker time')
  // The column's order, as ruled: the clock first, «آخرین خواندن از متاتریدر» directly under it, then the converter.
  await expect(startColumn(page).locator('[data-mt-read="box"]')).toBeVisible()
  const order = await startColumn(page).locator(':scope > *').evaluateAll((children) => children.map((one) =>
    ['data-day-clock', 'data-mt-read', 'data-converter'].find((name) => one.hasAttribute(name)) ?? '?'))
  expect(order).toEqual(['data-day-clock', 'data-mt-read', 'data-converter'])

  const boxOf = (locator: Locator) => locator.boundingBox()
  const [face, drawn, last, day, rail] = [
    await boxOf(clock(page).locator('svg')), await boxOf(clock(page)), await boxOf(startColumn(page).locator('[data-mt-read="box"]')),
    await boxOf(page.locator('[data-column]')), await boxOf(page.locator('[data-rail]')),
  ]
  if (face === null || drawn === null || last === null || day === null || rail === null) throw new Error('all are drawn')
  expect(face.width).toBeCloseTo(160, 0)
  expect(face.height).toBeCloseTo(160, 0)
  expect(last.y).toBeGreaterThanOrEqual(drawn.y + drawn.height)
  // Between the rail and the day, disjoint from both: left of the day left-to-right, right of it right-to-left.
  const rtl = await page.evaluate(() => document.documentElement.dir === 'rtl')
  if (rtl) {
    expect(drawn.x).toBeGreaterThanOrEqual(day.x + day.width)
    expect(drawn.x + drawn.width).toBeLessThanOrEqual(rail.x)
  } else {
    expect(drawn.x + drawn.width).toBeLessThanOrEqual(day.x)
    expect(drawn.x).toBeGreaterThanOrEqual(rail.x + rail.width)
  }
})

test('at 1280 with the rail there is no room: no clock; the rail put away, the clock is drawn', async ({ page }) => {
  const { accountId, today } = await clockDay(page, 'Clock 1280')
  await page.setViewportSize({ width: 1280, height: 900 })
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-column]')).toBeVisible()
  await expect(startColumn(page)).toHaveCount(0)
  await expect(page.locator('[data-day-clock]')).toHaveCount(0)

  await page.evaluate((key) => { window.localStorage.setItem(key, 'hidden') }, SIDEBAR_STORAGE_KEY)
  await openDayOf(page, accountId, today)
  await expect(clock(page)).toHaveAttribute('data-day-clock', 'broker')
  await expect(clock(page).locator('[data-clock-face]')).toHaveAttribute('data-clock-time', '10:09')
})

test('the converter under the last read: type in one field, the other fills at once; the day after is said; Esc clears', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await clockDay(page, 'Clock converter')
  await openDayOf(page, accountId, today)
  const converter = startColumn(page).locator('[data-converter]')
  const local = converter.locator('[data-converter-field="local"]')
  const broker = converter.locator('[data-converter-field="broker"]')
  await expect(converter).toHaveAttribute('data-converter', 'known')
  // Empty, the present minute as each placeholder; left to right in either direction of the page.
  await expect(local).toHaveValue('')
  await expect(local).toHaveAttribute('placeholder', '11:39')
  await expect(broker).toHaveAttribute('placeholder', '10:09')
  for (const field of [local, broker]) await expect(field).toHaveCSS('direction', 'ltr')

  // His 11:00 is the broker's 09:30 — no button.
  await local.fill('11:00')
  await expect(broker).toHaveValue('09:30')
  await expect(converter.locator('[data-converter-day]')).toHaveCount(0)
  // The broker's 23:00 is his 00:30 the next day: said under his field.
  await broker.fill('23:00')
  await expect(local).toHaveValue('00:30')
  await expect(converter.locator('[data-converter-day="next"]')).toHaveText('next day')
  const [mark, field] = [await converter.locator('[data-converter-day]').boundingBox(), await local.boundingBox()]
  if (mark === null || field === null) throw new Error('both are drawn')
  expect(mark.y).toBeGreaterThanOrEqual(field.y + field.height)

  await broker.press('Escape')
  await expect(local).toHaveValue('')
  await expect(broker).toHaveValue('')
  await expect(converter.locator('[data-converter-clear]')).toHaveCount(0)
})

test('the press: analogue by default and the LED font not fetched; a press shows the LED face in DSEG7, remembered across a reload; a press turns it back (C3b, D-1170)', async ({ page }) => {
  await page.setViewportSize(WIDE)
  const { accountId, today } = await clockDay(page, 'Clock press')
  // Every request the page makes, by Playwright — the page's own resource timings stop at 250 entries, which the dev
  // server's modules fill long before a press.
  const requested: string[] = []
  page.on('request', (request) => { requested.push(request.url()) })
  const fontFetched = (): boolean => requested.some((url) => url.includes('DSEG7Classic-Regular'))
  /** The stylesheet's DSEG7 face, as the document holds it: `unloaded` until a text in its family is drawn. */
  const ledFont = (): Promise<string> => page.evaluate(() => {
    let status = 'absent'
    document.fonts.forEach((one) => { if (one.family.replace(/"/g, '') === 'DSEG7 Classic') status = one.status })
    return status
  })
  await openDayOf(page, accountId, today)
  const face = clock(page).locator('button[data-clock-face]')
  await expect(face).toHaveAttribute('data-clock-face', 'analogue')
  await expect(face).toHaveAccessibleName(/Press for the LED face\.$/)
  expect(await ledFont(), 'the LED font is declared and not fetched while the analogue face is drawn').toBe('unloaded')
  expect(fontFetched()).toBe(false)

  await face.click()
  await expect(face).toHaveAttribute('data-clock-face', 'led')
  await expect(face.locator('[data-led-time]')).toHaveText('10:09')
  await expect(face).toHaveAccessibleName(/Press for the analogue face\.$/)
  await expect.poll(ledFont).toBe('loaded')
  expect(fontFetched()).toBe(true)
  const panel = await face.boundingBox()
  if (panel === null) throw new Error('the LED face is drawn')
  expect(panel.width).toBeLessThanOrEqual(260)
  // Left to right on either page: the hours before the minutes.
  await expect(face.locator('[data-led-time]')).toHaveCSS('direction', 'ltr')

  await page.reload()
  await expect(clock(page).locator('button[data-clock-face]')).toHaveAttribute('data-clock-face', 'led')
  await clock(page).locator('button[data-clock-face]').click()
  await expect(clock(page).locator('button[data-clock-face]')).toHaveAttribute('data-clock-face', 'analogue')
  await expect(clock(page).locator('svg')).toBeVisible()
})
