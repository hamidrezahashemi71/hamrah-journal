import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import type { GuardStatus } from '../shared/live-guard/status.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **«مکث» on screen** (PAUSE-1, D-1119…D-1122) — his journey through the presses on «وضعیت روز»'s end row. The rules are the
 * server's and the shared code's, held by their tests (the record, the refusals, S6, the words); this spec holds the screen:
 * the press, its popover, the written state, the early resume's one question, «وضعیت روز» folded — and the row one line high
 * at 1280 and at 390 (D-638). This run's accounts are bound to no login: their day is his own, so a time carries no «broker».
 *
 * Red-proofs, each against this file alone (in the browser): the presses' boxes not overhanging (the row grows); the early
 * resume's first focus on «Resume now»; the time box giving its "1" to the menu's type-ahead.
 */
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

/** The guard watching this account, today — so the strip draws its guard line above the end row (as `green3.spec.ts`). */
async function answerGuard(page: Page, accountId: string, day: string): Promise<void> {
  const guard: GuardStatus = {
    state: 'watching', account_id: accountId, login: 53_196_379, at: `${day}T12:30:00+03:30`, broker_day: day, trades: { n: 0, max: 5 },
    unavailable: [], unpriced: [], scale_differs: [], no_recorder: ['R16'],
    budget: { budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 }, lock: null },
    sizing: { per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} },
    prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 10_000_000, reader: 'never', recorded_at: null, moves_at: null,
    calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  }
  await page.route('**/api/live/accounts/*/alerts*', (route: Route) => route.fulfill({ json: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard } }))
}

async function openToday(page: Page, name: string): Promise<string> {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  await answerGuard(page, accountId, today)
  await openDayOf(page, accountId, today)
  await expect(page.locator('[data-day-pause]')).toBeVisible()
  return accountId
}

/** Pauses through the popover: the press, then one choice. */
async function pause(page: Page, choice: '15' | '30' | '60' | 'resumed'): Promise<void> {
  await page.locator('[data-day-pause]').click()
  await page.locator(`[data-day-pause-menu] [data-day-pause-choice="${choice}"]`).click()
  await expect(page.locator('[data-day-pause-menu]')).toHaveCount(0)
}

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (found === null) throw new Error('not drawn')
  return found
}

test('the pause press opens its menu; «15 minutes» pauses and says until when; the early play asks once, «Stay paused» keeps it', async ({ page }, testInfo) => {
  await openToday(page, `Pause (${testInfo.project.name})`)
  await expect(page.locator('[data-day-pause]')).toHaveAttribute('aria-label', 'Pause')
  await expect(page.locator('[data-day-pause]')).toHaveAttribute('aria-haspopup', 'menu')

  await page.locator('[data-day-pause]').click()
  const menu = page.locator('[data-day-pause-menu]')
  await expect(menu).toContainText('Pause trading')
  await expect(menu).toContainText('Orders already in MetaTrader and open positions are not touched.')
  await expect(menu.locator('[data-day-pause-choice="resumed"]')).toContainText('Until I resume')
  await expect(menu.locator('[data-day-pause-choice="15"]')).toContainText(/^15 minutes — until \d\d:\d\d/)
  await menu.locator('[data-day-pause-choice="15"]').click()

  await expect(page.locator('[data-day-pause-state="TIMED"]')).toHaveText(/^Paused until \d\d:\d\d$/)
  await expect(page.locator('[data-day-pause]')).toHaveCount(0)
  const play = page.locator('[data-day-pause-resume]')
  await expect(play).toHaveAttribute('aria-label', 'Resume')
  await expect(play).toBeFocused() // the face that replaced the press takes the keyboard

  // Before its end: one question, its first press and focus «Stay paused» — Enter keeps the pause.
  await play.click()
  const asking = page.getByRole('dialog')
  await expect(asking).toContainText(/^Resume before \d\d:\d\d\?/)
  await expect(asking).toContainText(/You paused until \d\d:\d\d — 1[45] minutes left\./)
  await expect(asking.locator('[data-day-pause-stay]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(asking).toHaveCount(0)
  await expect(page.locator('[data-day-pause-state="TIMED"]')).toBeVisible()

  await play.click()
  await page.getByRole('dialog').locator('[data-day-pause-resume-now]').click()
  await expect(page.locator('[data-day-pause-state]')).toHaveCount(0)
  await expect(page.locator('[data-day-pause]')).toBeVisible()
})

test('«Until I resume» pauses, says «Paused», and its play resumes with no question; «وضعیت روز» folded names it first', async ({ page }, testInfo) => {
  await openToday(page, `Pause open (${testInfo.project.name})`)
  await pause(page, 'resumed')
  await expect(page.locator('[data-day-pause-state="UNTIL_RESUMED"]')).toHaveText('Paused')

  await page.locator('[data-day-status] h2 button').click() // fold «وضعیت روز»
  await expect(page.locator('[data-day-status-line] bdi').first()).toHaveAttribute('data-day-status-fact', 'pause')
  await expect(page.locator('[data-day-status-fact="pause"]')).toHaveText('Paused')
  await page.locator('[data-day-status] h2 button').click()

  await page.locator('[data-day-pause-resume]').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-day-pause]')).toBeVisible()
  await expect(page.locator('[data-day-pause-state]')).toHaveCount(0)
})

test('«Until…» opens a time box whose keys are its own: a typed "1" stays in it, Enter pauses until the time typed', async ({ page }, testInfo) => {
  await openToday(page, `Pause until (${testInfo.project.name})`)
  const later = new Date(Date.now() + 40 * 60_000)
  test.skip(later.getDate() !== new Date().getDate(), 'within 40 minutes of his midnight: no later time today to type')
  const typed = `${String(later.getHours()).padStart(2, '0')}:${String(later.getMinutes()).padStart(2, '0')}`

  await page.locator('[data-day-pause]').click()
  await page.locator('[data-day-pause-menu] [data-day-pause-until]').click()
  const time = page.locator('[data-day-pause-time]')
  await expect(time).toBeFocused()
  await page.keyboard.type('1')
  await expect(time).toHaveValue('1') // the menu's type-ahead did not take it
  await expect(time).toBeFocused()
  await time.fill(typed)
  await expect(page.locator('[data-day-pause-menu]')).toContainText('your time')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-day-pause-state="TIMED"]')).toHaveText(`Paused until ${typed}`)
})

/** The stop (PAUSE-1 §2.7, D-1123): the square says what ending does before why, and Enter as it opens ends nothing. */
test('the square asks first: what ending does — the pause too — and Enter as it opens does not end the day', async ({ page }, testInfo) => {
  await openToday(page, `Pause stop (${testInfo.project.name})`)
  await pause(page, '60')
  const square = page.locator('[data-day-end]')
  await expect(square).toHaveAttribute('aria-label', 'End the day')
  await square.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-day-end-orders="0"]')).toHaveText('The journal has no pending order in MetaTrader now.')
  await expect(dialog.locator('[data-day-end-paused]')).toHaveText('The pause ends with it.')
  await expect(dialog.locator('[data-day-end-final]')).toHaveText('This cannot be undone today.')

  // Enter on whatever has the focus as it opens: a chip takes it as its own press; the day is not ended.
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  await expect(page.locator('[data-day-ended]')).toHaveCount(0)

  await dialog.locator('[data-chips="day-end"] [data-chip="MANUAL"]').click()
  await dialog.locator('[data-day-end-save]').click()
  await expect(page.locator('[data-day-ended="MANUAL"]')).toBeVisible()
  await expect(page.locator('[data-day-pause-state]')).toHaveCount(0) // the pause ended with the day
  await expect(page.locator('[data-day-pause], [data-day-pause-resume]')).toHaveCount(0)
})

for (const width of [1280, 390] as const) {
  test(`the end row stays one line high at ${String(width)} — paused and not — its boxes 20 px, apart from the row above`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await openToday(page, `Pause rows ${String(width)} (${testInfo.project.name})`)
    const strip = page.locator('[data-alert-strip]')
    const guardRow = strip.locator('[data-strip-row="guard"]')
    const endRow = strip.locator('[data-strip-row="day-end"]')
    const above = strip.locator('[data-strip-row="notices"]')
    for (const state of ['not paused', 'paused'] as const) {
      if (state === 'paused') await pause(page, '30')
      const press = strip.locator(state === 'paused' ? '[data-day-pause-resume]' : '[data-day-pause]')
      const [guard, end, row, glyph] = [await box(guardRow), await box(endRow), await box(above), await box(press)]
      expect(Math.abs(end.height - guard.height), `${state}: the end row ${String(end.height)} px, the guard's ${String(guard.height)}`).toBeLessThanOrEqual(0.5)
      expect([glyph.width, glyph.height], `${state}: the press's box`).toEqual([20, 20])
      expect(glyph.y, `${state}: the press clears the row above`).toBeGreaterThanOrEqual(row.y + row.height)
    }
  })
}
