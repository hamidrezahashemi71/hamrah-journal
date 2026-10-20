import { expect, test, type Page } from '@playwright/test'

import { SESSIONS_STORAGE_KEY } from '../client/features/sessions/sessionsOpen.ts'
import { accountByApi, openDayOf } from './account-api.ts'

/**
 * **«سشن‌های معاملاتی»** (FIELD-3, owner 2026-10-19, D-634…D-637): the exchanges open now, beside the day where the side
 * column fits, else one line under the header's calls. His clock is Tehran's, set here as the browser's zone; the instant
 * is Playwright's, so each line's figure is worked out by hand:
 *
 * Monday 19 October 2026, 11:30 UTC = 15:00 in Tehran. London (BST) is open 07:00–16:00 UTC: 4 h 30 min left. New York
 * (EDT) and the London/New York overlap open at 12:00 UTC = 15:30 his time. Tokyo closed at 09:00 UTC. Sydney (AEDT since
 * 4 October) closed at 05:00 UTC, and opens again at 20:00 UTC = 23:30 his time.
 */
test.use({ timezoneId: 'Asia/Tehran' })

const MONDAY = '2026-10-19'
const MONDAY_AFTERNOON = new Date('2026-10-19T11:30:00Z')
const SATURDAY = new Date('2026-10-24T09:00:00Z')
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

const box = (page: Page) => page.locator('[data-sessions-box]')
const line = (page: Page, session: string) => box(page).locator(`[data-session="${session}"]`)
const strip = (page: Page) => page.locator('[data-sessions-strip]')

test('beside the day: the open session in weight with its time left, ticking each minute; the rest muted with their start on his clock', async ({ page }) => {
  await page.setViewportSize({ width: 1330, height: 900 })
  await page.clock.install({ time: MONDAY_AFTERNOON })
  const accountId = await accountByApi(page, 'Sessions wide', NO_RULES)
  await openDayOf(page, accountId, MONDAY)

  await expect(box(page)).toHaveAttribute('data-sessions-box', 'open')
  // Above the position feed, in the one column beside the day; and no line of them under the header.
  const [sessions, feed] = [await box(page).boundingBox(), await page.locator('[data-position-feed]').boundingBox()]
  expect((sessions?.y ?? NaN) + (sessions?.height ?? NaN)).toBeLessThanOrEqual(feed?.y ?? NaN)
  await expect(page.locator('[data-header-row="sessions"]')).toHaveCount(0)

  await expect(line(page, 'london')).toHaveAttribute('data-session-state', 'active')
  await expect(line(page, 'london').locator('[data-session-left]')).toHaveText('4 h 30 min')
  await expect(line(page, 'new_york')).toHaveAttribute('data-session-state', 'upcoming')
  await expect(line(page, 'new_york').locator('[data-session-starts]')).toHaveText('starts 15:30')
  await expect(line(page, 'london_new_york').locator('[data-session-starts]')).toHaveText('starts 15:30')
  await expect(line(page, 'tokyo')).toHaveAttribute('data-session-state', 'past')
  await expect(line(page, 'tokyo').locator('[data-session-left], [data-session-starts]')).toHaveCount(0)
  await expect(line(page, 'sydney')).toHaveAttribute('data-session-state', 'past')
  const weight = (session: string) => line(page, session).evaluate((element) => getComputedStyle(element).fontWeight)
  expect(await weight('london')).toBe('600')
  expect(await weight('tokyo')).not.toBe('600')

  // A minute on: the countdown follows the wall clock.
  await page.clock.runFor(60_000)
  await expect(line(page, 'london').locator('[data-session-left]')).toHaveText('4 h 29 min')

  // Folded to its rail, remembered by this browser — the open session counted on it.
  await box(page).getByRole('button', { name: 'Fold the trading sessions' }).click()
  await expect(box(page)).toHaveAttribute('data-sessions-box', 'folded')
  await expect(box(page).locator('[data-sessions-count]')).toHaveText('1')
  expect(await page.evaluate((key) => window.localStorage.getItem(key), SESSIONS_STORAGE_KEY)).toBe('folded')
  await page.reload()
  await expect(box(page)).toHaveAttribute('data-sessions-box', 'folded')
})

for (const width of [1310, 390]) {
  test(`at ${String(width)} px, one line under the calls: the open session and its time left, nothing else`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.clock.install({ time: MONDAY_AFTERNOON })
    const accountId = await accountByApi(page, `Sessions narrow ${String(width)}`, NO_RULES)
    await openDayOf(page, accountId, MONDAY)

    await expect(box(page)).toHaveCount(0)
    await expect(strip(page).locator('[data-session]')).toHaveCount(1)
    await expect(strip(page).locator('[data-session="london"]')).toContainText('London')
    await expect(strip(page).locator('[data-session-left]')).toHaveText('4 h 30 min')
    // Under the calls' history line, and above the balance tile.
    const [history, row, tile] = await Promise.all(['[data-header-row="history"]', '[data-header-row="sessions"]', '[data-balance-tile]']
      .map(async (selector) => page.locator(selector).boundingBox()))
    expect(row?.y ?? NaN).toBeGreaterThanOrEqual((history?.y ?? NaN) + (history?.height ?? NaN) - 0.5)
    expect(tile?.y ?? NaN).toBeGreaterThanOrEqual((row?.y ?? NaN) + (row?.height ?? NaN) - 0.5)
  })
}

test('on a weekend by the broker’s calendar, every line is muted under «Market closed»', async ({ page }) => {
  await page.setViewportSize({ width: 1330, height: 900 })
  await page.clock.install({ time: SATURDAY })
  const accountId = await accountByApi(page, 'Sessions weekend', NO_RULES)
  await openDayOf(page, accountId, '2026-10-24')

  await expect(box(page).locator('[data-sessions-closed]')).toHaveText('Market closed')
  await expect(box(page).locator('[data-session-state="closed"]')).toHaveCount(5)
  await expect(box(page).locator('[data-session-left], [data-session-starts]')).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 900 })
  await expect(strip(page).locator('[data-sessions-closed]')).toHaveText('Market closed')
  await expect(strip(page).locator('[data-session]')).toHaveCount(0)
})

/**
 * His notes are the journal's (D-637): written in Settings → «Sessions», read by the session line as its tooltip, with a
 * dot. The only spec that writes them; each shard has its own journal, so nothing else reads them under it.
 */
test('a note saved in Settings is the session line’s tooltip, marked by a dot — and an empty line removes it', async ({ page }) => {
  await page.setViewportSize({ width: 1330, height: 900 })
  await page.clock.install({ time: MONDAY_AFTERNOON })
  const accountId = await accountByApi(page, 'Sessions notes', NO_RULES)
  const note = 'Only after the Asian high breaks'

  await page.goto('/#/settings')
  const form = page.locator('[data-session-notes-form]')
  await form.locator('[data-session-note="london"]').fill(note)
  await form.locator('[data-session-notes-save]').click()
  await expect(form.locator('[data-session-notes-said="saved"]')).toHaveText('Saved.')

  await openDayOf(page, accountId, MONDAY)
  await expect(line(page, 'london')).toHaveAttribute('title', note)
  await expect(line(page, 'london').locator('[data-session-note-dot]')).toHaveCount(1)
  await expect(line(page, 'tokyo')).not.toHaveAttribute('title', /./)
  await expect(line(page, 'tokyo').locator('[data-session-note-dot]')).toHaveCount(0)

  await page.goto('/#/settings')
  await expect(form.locator('[data-session-note="london"]')).toHaveValue(note)
  await form.locator('[data-session-note="london"]').fill('')
  await form.locator('[data-session-notes-save]').click()
  await expect(form.locator('[data-session-notes-said="saved"]')).toBeVisible()
  await openDayOf(page, accountId, MONDAY)
  await expect(line(page, 'london').locator('[data-session-note-dot]')).toHaveCount(0)
})
