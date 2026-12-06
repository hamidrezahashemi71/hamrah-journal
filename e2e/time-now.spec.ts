import { expect, test, type Page } from '@playwright/test'

import type { Card } from '../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../shared/time.ts'
import { openWhenFields } from './form-cases.ts'
import { dialogClosed, openADay } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **"Now" on the time field** (14c §8, D-211) — the one item of 14c that changes what gets recorded.
 *
 * He opens a plan, reads the chart, decides, and saves minutes later; the box still says when he opened it. The
 * button puts the clock back — the time, never the day — and it is there only when the instant it would write is
 * dated today, because today's clock on yesterday's date is a moment that never happened.
 *
 * The browser clock is pinned with `page.clock.setFixedTime`, which fixes `Date` and leaves timers running, so
 * "a few minutes later" is a second pin rather than a wait. Pinned to the real date: the server files by its own
 * clock, and the two must agree on which day is today.
 *
 * **Cannot see:** a form left open across midnight (the press re-asks and does nothing — `time.now.test.ts`
 * covers the date question, not the stale render).
 *
 * At 1280 × 720 a #note's day and time are one folded line (UX-13 item 11-1, D-1172), with no Now on it: each #note form
 * here is opened first, the one way every spec opens it (`openWhenFields`), so an absent Now is about the date — never
 * about a box folded away.
 */

const at = (hours: number, minutes: number): Date => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes)
}

const nowButton = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Now', exact: true })
const timeBox = (page: Page) => page.getByRole('dialog').getByLabel('Time', { exact: true })
const dayBox = (page: Page) => page.getByRole('dialog').getByLabel('Day', { exact: true })

test('on today’s tab, Now moves the time to the clock — and only the time', async ({ page }) => {
  await page.clock.setFixedTime(at(10, 0))
  await openADay(page, 'Now today')
  const { today } = todayAndYesterday()

  await newCardButton(page, 'PLAN').click()
  await expect(timeBox(page), 'a new card opens on the clock').toHaveValue('10:00')
  await expect(dayBox(page)).toHaveValue(today)

  // Seven minutes of reading the chart.
  await page.clock.setFixedTime(at(10, 7))
  await nowButton(page).click()

  await expect(timeBox(page), 'the time is the minute of the press').toHaveValue('10:07')
  await expect(dayBox(page), 'the day is untouched').toHaveValue(today)
  await expect(page.getByRole('dialog', { name: 'New plan' }), 'the press did not submit or close the form').toBeVisible()
})

test('a typed time is replaced only when he presses it, and what is saved is the synced minute', async ({ page }) => {
  await page.clock.setFixedTime(at(9, 0))
  await openADay(page, 'Now saved')

  await newCardButton(page, 'NOTE').click()
  await page.getByRole('dialog').getByLabel('Note', { exact: true }).fill('Synced before saving')
  await openWhenFields(page)
  await timeBox(page).fill('0830')

  await page.clock.setFixedTime(at(9, 12))
  await expect(timeBox(page), 'the clock moving does not move the box').toHaveValue('0830')
  await nowButton(page).click()
  await expect(timeBox(page)).toHaveValue('09:12')

  await page.getByRole('button', { name: 'Add Note' }).click()
  await dialogClosed(page)

  const { today } = todayAndYesterday()
  const response = await page.request.get(`/api/accounts/${accountOnPage(page)}/days/${today}`)
  const { cards } = (await response.json()) as { cards: Card[] }
  expect(cards).toHaveLength(1)
  expect(cards[0]?.day, 'filed under today').toBe(today)
  expect(cards[0]?.occurred_at, 'the instant is today at the synced minute').toMatch(new RegExp(`^${today}T09:12:00[+-]\\d{2}:\\d{2}$`))
})

test('on an older tab there is no Now — for a new card, and for a card written that day', async ({ page }) => {
  await openADay(page, 'Now yesterday')
  const accountId = accountOnPage(page)
  const { today, yesterday } = todayAndYesterday()
  // Its instant is yesterday too: left out, the server would stamp it now, and it would have happened today.
  const noonYesterday = nowIsoWithOffset(new Date(`${yesterday}T12:00:00`))
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: yesterday, occurred_at: noonYesterday, body: 'Written yesterday' })

  // The control is real on today's tab, so its absence below is about the date and not a missing button.
  await newCardButton(page, 'NOTE').click()
  await openWhenFields(page)
  await expect(nowButton(page)).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  await page.goto(`/#/accounts/${accountId}/${yesterday.slice(0, 7)}?day=${yesterday}`)
  await expect(page.getByText('Written yesterday')).toBeVisible()
  await expect(newCardButton(page, 'NOTE')).toBeEnabled()

  await newCardButton(page, 'NOTE').click()
  await openWhenFields(page)
  await expect(dayBox(page)).toHaveValue(yesterday)
  await expect(timeBox(page)).toBeVisible()
  await expect(nowButton(page), 'a new card on yesterday’s tab offers no Now').toHaveCount(0)

  // Moving the new card to today makes its instant today, and the control comes back — it follows the date.
  await dayBox(page).fill(today)
  await expect(nowButton(page)).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByRole('dialog', { name: 'Edit note' })).toBeVisible()
  await openWhenFields(page)
  await expect(timeBox(page), 'the time box is drawn, so the absence below is Now’s alone').toBeVisible()
  await expect(nowButton(page), 'a card that happened yesterday offers no Now').toHaveCount(0)
})
