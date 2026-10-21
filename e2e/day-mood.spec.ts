import { expect, test, type Page } from '@playwright/test'

import type { DayMoodsView } from '../shared/schemas/day-mood.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { todayAndYesterday } from './journal-api.ts'

/**
 * **«حال و هوا» in the header** (FIELD-1F, D-612…D-615). The rules are the server's and held by its tests (the no-op,
 * the current day only, the note's line); this spec holds the screen: one press sets a mood, the note goes with it, the
 * mood in force does nothing again, the history opens on the latest three with «All (N)», a past day shows its mood
 * and offers no menu, and a phone shows the icon alone.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const header = (page: Page) => page.locator('header[data-sticky-bar]')
const chip = (page: Page) => header(page).locator('[data-mood-chip]')

async function rows(page: Page, accountId: string, day: string): Promise<DayMoodsView['rows']> {
  return ((await (await page.request.get(`/api/day-mood/accounts/${accountId}/days/${day}`)).json()) as DayMoodsView).rows
}

async function pick(page: Page, name: string, note = ''): Promise<void> {
  await chip(page).click()
  const menu = page.locator('[data-mood-menu]')
  await expect(menu).toBeVisible()
  if (note !== '') await menu.getByLabel('Note (optional) — after typing it, pick your mood').fill(note)
  await menu.getByRole('menuitemradio', { name }).click()
  await expect(menu).toHaveCount(0)
}

test('one press sets a mood with its note; the mood in force does nothing; the history shows the latest three', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Mood', NO_RULES)
  await openDayOf(page, accountId, today)

  await expect(chip(page)).toHaveAttribute('data-day-mood', 'UNSET')
  // GREEN-2 (§79): the day that takes a mood and has none says so.
  await expect(chip(page)).toHaveText('Today’s mood not recorded')
  await expect(chip(page)).toHaveAttribute('title', 'Mood: Today’s mood not recorded — press to change')

  await pick(page, 'Calm/focused', 'slept well')
  await expect(chip(page)).toHaveAttribute('data-day-mood', 'CALM')
  await expect(chip(page)).toHaveText('Calm/focused')
  expect((await rows(page, accountId, today)).map(({ mood, note }) => [mood, note])).toEqual([['CALM', 'slept well']])

  // The mood in force is pressed, and a press on it writes nothing — the note box says why (owner's answer Q3).
  await chip(page).click()
  const menu = page.locator('[data-mood-menu]')
  await expect(menu.getByRole('menuitemradio', { name: 'Calm/focused' })).toHaveAttribute('aria-checked', 'true')
  await expect(menu.getByLabel('Note (optional) — after typing it, pick your mood')).toHaveAttribute('title', 'A note is saved only when the mood changes')
  await menu.getByLabel('Note (optional) — after typing it, pick your mood').fill('again')
  await menu.getByRole('menuitemradio', { name: 'Calm/focused' }).click()
  await expect(menu).toHaveCount(0)
  expect(await rows(page, accountId, today)).toHaveLength(1)
  // The ignored note is gone from the box, so it cannot ride on the next mood.
  await chip(page).click()
  await expect(menu.getByLabel('Note (optional) — after typing it, pick your mood')).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  for (const name of ['Impatient', 'Angry/revengeful', 'Tired']) await pick(page, name)
  await expect(chip(page)).toHaveAttribute('data-day-mood', 'TIRED')

  // Collapsed until he opens it; then the latest three, newest first, and «All (4)» for the day's whole list.
  const toggle = header(page).locator('[data-history-toggle="mood"]')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  const panel = header(page).locator('[data-history-panel="mood"]')
  await expect(panel.locator('[data-change-row]')).toHaveText([/^\d\d:\d\d · Tired$/, /^\d\d:\d\d · Angry\/revengeful$/, /^\d\d:\d\d · Impatient$/])
  await panel.locator('[data-change-all]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(`Every mood change — ${today}`)
  await expect(dialog.locator('[data-change-row]')).toHaveCount(4)
  await expect(dialog.locator('[data-change-row]').last()).toHaveText(/^\d\d:\d\d · Calm\/focused · slept well$/)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('a past day shows its last mood and offers no menu', async ({ page }) => {
  const { yesterday } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Mood past', NO_RULES)
  await openDayOf(page, accountId, yesterday)
  await expect(chip(page)).toHaveAttribute('data-day-mood', 'UNSET')
  await expect(chip(page)).toHaveAttribute('title', 'Mood: Not recorded — Only the current day’s mood can be set.')
  await expect(header(page).getByRole('button', { name: /^Mood:/ })).toHaveCount(0)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 } })

  test('the chip is the icon alone, its name in the tooltip', async ({ page }) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, 'Mood phone', NO_RULES)
    const set = await page.request.post(`/api/day-mood/accounts/${accountId}/days/${today}`, { data: { mood: 'GREEDY', note: '' } })
    expect(set.ok(), await set.text()).toBe(true)
    await openDayOf(page, accountId, today)
    await expect(chip(page)).toHaveAttribute('data-day-mood', 'GREEDY')
    await expect(chip(page).locator('[data-mood-icon="GREEDY"]')).toBeVisible()
    await expect(chip(page).locator('[data-mood-name]')).toBeHidden()
    await expect(chip(page)).toHaveAttribute('title', 'Mood: Greedy/FOMO — press to change')
  })
})
