import { expect, test, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import type { NewsDay, NewsDayEvent } from '../shared/news/news-days.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **Nothing in the day header moves with what the day holds** (BUG-2, owner's screenshots 2026-10-15, D-569).
 *
 * The header is five fixed rows — the month, «کانتکست روز» with «حال و هوا», the histories' line (FIELD-1F), the balance
 * tile, «برنامهٔ خبر» — and a sixth at these widths, where no side column is drawn: the sessions open now (FIELD-3,
 * D-636), one line reserved whether or not one is open. Under it «پلن‌های باز»
 * and the calendar. With a short context history the toggle used to sit beside the tile and with a long one take a
 * row of its own; the news strip existed on a news day only. Each moved the calendar. What is measured here is where
 * the calendar actually lands, in the browser, across what changes from day to day: no call or three, no release, six,
 * or an unknown calendar. The news read is stubbed as `news-day.spec.ts` stubs it, for the reason it gives.
 *
 * The one movement allowed besides the strip opened: the reason line under a call he is choosing (owner, 2026-10-15) —
 * and then by that row's growth only.
 */
type StorageState = Exclude<Parameters<typeof test.use>[0]['storageState'], string | undefined>
const FARSI: StorageState = { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'fa' }, ...HARNESS_PINS] }] }
test.use({ storageState: FARSI })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

const release = (day: string, value_id: string, name: string, hhmm: string): NewsDayEvent => ({
  value_id, name, code: name.toLowerCase(), currency: 'USD', ignored: false, at: `${day}T${hhmm}:00+03:30`,
  at_broker_unix: Date.parse(`${day}T${hhmm}:00Z`) / 1000 - 1_800,
})

const sixReleases = (day: string): NewsDayEvent[] => [
  ...['Retail Sales', 'Core Retail Sales', 'PPI', 'Philly Fed', 'Initial Jobless Claims'].map((name, i) => release(day, String(i + 1), name, '16:00')),
  release(day, '6', 'EIA Crude Oil Stocks Change', '18:30'),
]

const LONG_REASON = 'زیر سقف دیروز بسته شد، ولی لندن برگشت و نیویورک هنوز تصمیم نگرفته — تا خبر صبر می‌کنم'

const header = (page: Page) => page.locator('header[data-sticky-bar]')
const top = async (page: Page, selector: string): Promise<{ y: number; bottom: number }> => {
  const box = await page.locator(selector).first().boundingBox()
  expect(box, `${selector} is laid out`).not.toBeNull()
  return { y: box?.y ?? NaN, bottom: (box?.y ?? NaN) + (box?.height ?? NaN) }
}

for (const width of [390, 1280]) {
  test.describe(`at ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 900 } })

    test('the calendar sits at one height whatever the day holds, and the toggle never shares the tile’s row', async ({ page }) => {
      const { today } = todayAndYesterday()
      await page.clock.setFixedTime(new Date(`${today}T12:00:00+03:30`))
      let news: NewsDay = { state: 'known', events: [] }
      await page.route('**/api/news-days/**', (route: Route) => route.fulfill({ json: { days: { [today]: news } } }))

      const plain = await accountByApi(page, `Rows plain ${String(width)}`, NO_RULES)
      const called = await accountByApi(page, `Rows called ${String(width)}`, NO_RULES)
      for (const [context, note] of [['DOWN', ''], ['RANGE', ''], ['UP', LONG_REASON]] as const) {
        const response = await page.request.post(`/api/day-context/accounts/${called}/days/${today}`, { data: { context, note } })
        expect(response.ok(), `the call was set: ${await response.text()}`).toBe(true)
      }
      // And four moods (FIELD-1F), the last with a long note: neither the chip nor the history line may move a row.
      for (const [mood, note] of [['CALM', ''], ['IMPATIENT', ''], ['ANGRY', ''], ['TIRED', LONG_REASON.slice(0, 80).trim()]] as const) {
        const response = await page.request.post(`/api/day-mood/accounts/${called}/days/${today}`, { data: { mood, note } })
        expect(response.ok(), `the mood was set: ${await response.text()}`).toBe(true)
      }

      const seen: Record<string, number> = {}
      async function measure(label: string, accountId: string, day: NewsDay): Promise<void> {
        news = day
        await openDayOf(page, accountId, today)
        await expect(page.getByRole('region', { name: /پلن‌های باز/ })).toContainText('پلن بازی نیست')
        await expect(header(page).locator('[data-tile-start]')).toBeVisible()
        // The calls and the moods are behind their collapsed buttons; the status line holds the call in force only (Q2).
        await expect(header(page).locator('[data-history-panel]')).toHaveCount(0)
        if (accountId === called) {
          await expect(header(page).locator('[data-context-status]')).not.toContainText('نزولی')
          await expect(header(page).locator('[data-mood-chip]')).toHaveAttribute('data-day-mood', 'TIRED')
        }
        if (day.state === 'known' && day.events.length > 0) await expect(header(page).locator('[data-news-plan-toggle]')).toHaveText('و 5 رویداد دیگر')
        await page.waitForLoadState('networkidle')
        seen[label] = (await top(page, '[role="tablist"]')).y

        // The rows, in their order: the month, the call, the histories' line, the sessions, the tile, the news, the open
        // plans, the calendar.
        const rows = [
          await top(page, 'header[data-sticky-bar] h2'),
          await top(page, '[data-header-row="context"]'),
          await top(page, '[data-header-row="history"]'),
          await top(page, '[data-header-row="sessions"]'),
          await top(page, '[data-balance-tile]'),
          await top(page, '[data-news-plan]'),
          await top(page, 'section[aria-labelledby]'),
          await top(page, '[role="tablist"]'),
        ]
        for (let index = 1; index < rows.length; index += 1) {
          expect(rows[index]?.y ?? NaN, `${label}: row ${String(index + 1)} is below row ${String(index)}`).toBeGreaterThanOrEqual((rows[index - 1]?.bottom ?? Infinity) - 0.5)
        }
      }

      await measure('no call, no release', plain, { state: 'known', events: [] })
      await expect(header(page).locator('[data-news-plan]')).toHaveText('امروز خبر مهمی نیست')
      await measure('no call, six releases', plain, { state: 'known', events: sixReleases(today) })
      await measure('three calls, no release', called, { state: 'known', events: [] })
      // The long reason is cut short on screen and whole in the tooltip.
      await expect(header(page).locator('[data-context-status]')).toHaveAttribute('title', new RegExp(LONG_REASON))
      await measure('three calls, six releases', called, { state: 'known', events: sixReleases(today) })
      await measure('three calls, calendar unknown', called, { state: 'unknown' })
      await expect(header(page).locator('[data-news-plan]')).toHaveText('تقویم خبر در دسترس نیست')

      const first = seen['no call, no release'] ?? NaN
      for (const [label, y] of Object.entries(seen)) expect(Math.abs(y - first), `${label}: the calendar at ${String(y)}, not ${String(first)}`).toBeLessThanOrEqual(0.5)
    })

    test('choosing a call opens its reason line, and the calendar moves by that line only', async ({ page }) => {
      const { today } = todayAndYesterday()
      await page.route('**/api/news-days/**', (route: Route) => route.fulfill({ json: { days: { [today]: { state: 'known', events: [] } } } }))
      const accountId = await accountByApi(page, `Rows choosing ${String(width)}`, NO_RULES)
      await openDayOf(page, accountId, today)
      await expect(header(page).locator('[data-tile-start]')).toBeVisible()
      await page.waitForLoadState('networkidle')

      const where = async (): Promise<{ month: number; context: number; tile: number; calendar: number }> => ({
        month: (await top(page, 'header[data-sticky-bar] h2')).y,
        context: (await top(page, '[data-day-context]')).y,
        tile: (await top(page, '[data-balance-tile]')).y,
        calendar: (await top(page, '[role="tablist"]')).y,
      })
      const resting = await where()
      await header(page).locator('[data-context-choice="UP"]').click()
      await expect(header(page).locator('[data-context-note]')).toBeFocused()
      const open = await where()
      // The month and the call stay where they were; the tile moves down by the reason line, and the calendar by exactly as much.
      expect(open.month).toBe(resting.month)
      expect(open.context).toBe(resting.context)
      expect(open.tile - resting.tile).toBeGreaterThan(10)
      expect(open.calendar - resting.calendar).toBe(open.tile - resting.tile)

      await page.keyboard.press('Escape')
      await expect(header(page).locator('[data-context-note]')).toHaveCount(0)
      expect(await where()).toEqual(resting)
    })

    /**
     * **The collapsed header is as tall as before FIELD-1F** (owner's answer Q1): the histories' line takes exactly the
     * room the tile's «از سقف» line gave back — one tile line's height, and no row gap of its own — and the mood chip sits
     * inside the context row. Both histories start collapsed; opened, their panels stack under the line, in order.
     */
    test('the histories’ line takes the room «از سقف» gave back, the chip stays in its row, and opened panels stack', async ({ page }) => {
      const { today } = todayAndYesterday()
      await page.route('**/api/news-days/**', (route: Route) => route.fulfill({ json: { days: { [today]: { state: 'known', events: [] } } } }))
      const accountId = await accountByApi(page, `Rows histories ${String(width)}`, NO_RULES)
      await openDayOf(page, accountId, today)
      await expect(header(page).locator('[data-tile-start]')).toBeVisible()
      await page.waitForLoadState('networkidle')

      const context = await top(page, '[data-header-row="context"]')
      const history = await top(page, '[data-header-row="history"]')
      const start = await top(page, '[data-tile-start]')
      expect(history.y - context.bottom, 'no row gap above the histories’ line').toBeCloseTo(0, 0)
      expect(history.bottom - history.y, 'the line is one tile line tall').toBeCloseTo(start.bottom - start.y, 0)
      const chip = await top(page, '[data-mood-chip]')
      expect(chip.y).toBeGreaterThanOrEqual(context.y - 0.5)
      expect(chip.bottom).toBeLessThanOrEqual(context.bottom + 0.5)
      for (const which of ['context', 'mood']) await expect(header(page).locator(`[data-history-toggle="${which}"]`)).toHaveAttribute('aria-expanded', 'false')
      await expect(header(page).locator('[data-history-panel]')).toHaveCount(0)

      await header(page).locator('[data-history-toggle="mood"]').click()
      await header(page).locator('[data-history-toggle="context"]').click()
      const contextPanel = await top(page, '[data-history-panel="context"]')
      const moodPanel = await top(page, '[data-history-panel="mood"]')
      const toggles = await top(page, '[data-history-toggle="context"]')
      expect(contextPanel.y, 'the panels open under the buttons').toBeGreaterThanOrEqual(toggles.bottom - 0.5)
      expect(moodPanel.y, 'and stack, the context’s first').toBeGreaterThanOrEqual(contextPanel.bottom - 0.5)
      expect((await top(page, '[data-balance-tile]')).y, 'the tile is pushed below them').toBeGreaterThanOrEqual(moodPanel.bottom - 0.5)
      await expect(header(page).locator('[data-history-panel="mood"]')).toHaveText('ثبت نشده')
      await expect(header(page).locator('[data-history-panel="context"]')).toHaveText('تعیین نشده')
    })
  })
}
