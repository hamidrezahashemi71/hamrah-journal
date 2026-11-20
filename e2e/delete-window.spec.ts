import { expect, test, type Locator, type Page } from '@playwright/test'

import { dialogClosed, openADay, toastOf } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'
import { kindRow } from './kind-row.ts'

/**
 * **The fifteen seconds between a delete and a deletion** (day 17 §2, §3).
 *
 * The clock is Playwright's, not the wall's: these specs move time rather than wait it out, so the window's real
 * length is asserted rather than approximated by a sleep.
 *
 * **What is destroyed is checked against the server, never the screen** — a row that is gone from a list and a row
 * that is gone from the journal are exactly the two things this feature must not confuse.
 */

const rowOf = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })
const strip = (page: Page): Locator => page.locator('[data-undo-strip]')
const deletedSection = (page: Page): Locator => page.getByRole('region', { name: 'Deleted cards on this day' })

async function deleteRow(page: Page, row: Locator): Promise<void> {
  await row.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete card' }).click()
  await dialogClosed(page)
}

/** What the journal holds for the day: the live cards, and the deleted ones still recoverable. */
async function dayState(page: Page, accountId: string): Promise<{ live: number; deleted: number }> {
  const { today } = todayAndYesterday()
  const day = await page.request.get(`/api/accounts/${accountId}/days/${today}`)
  const deleted = await page.request.get(`/api/accounts/${accountId}/days/${today}/deleted`)
  return {
    live: ((await day.json()) as { cards: unknown[] }).cards.length,
    deleted: ((await deleted.json()) as unknown[]).length,
  }
}

async function aDayOfCards(page: Page, name: string, count: number): Promise<string> {
  await openADay(page, name)
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  for (let index = 0; index < count; index += 1) {
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: `Note ${String(index + 1)}` })
  }
  await postCard(page, goldPlan(accountId, today, 439_000, 10))
  await page.reload()
  return accountId
}

test('the countdown runs out and the card is gone for good', async ({ page }) => {
  await page.clock.install()
  const accountId = await aDayOfCards(page, 'Window out', 0)

  await deleteRow(page, kindRow(page, 'PLAN'))
  await expect(strip(page).getByRole('status')).toContainText('gone for good in 15s')
  expect(await dayState(page, accountId), 'deleted, and still recoverable').toEqual({ live: 0, deleted: 1 })

  await page.clock.fastForward(8_000)
  await expect(strip(page).getByRole('status'), 'the number counts down').toContainText('gone for good in 7s')
  expect(await dayState(page, accountId), 'and nothing has happened yet').toEqual({ live: 0, deleted: 1 })

  await page.clock.fastForward(8_000)
  await expect(strip(page)).toHaveCount(0)
  await expect.poll(() => dayState(page, accountId), 'at zero it leaves the journal').toEqual({ live: 0, deleted: 0 })
  await expect(deletedSection(page)).toHaveCount(0)
})

test('Undo at the tenth second brings it back, whole', async ({ page }) => {
  await page.clock.install()
  const accountId = await aDayOfCards(page, 'Window undo', 0)

  await deleteRow(page, kindRow(page, 'PLAN'))
  await page.clock.fastForward(10_000)
  await strip(page).getByRole('button', { name: 'Undo' }).click()

  await expect(kindRow(page, 'PLAN')).toBeVisible()
  await expect(strip(page)).toHaveCount(0)
  await expect.poll(() => dayState(page, accountId)).toEqual({ live: 1, deleted: 0 })

  // The window is over: waiting now destroys nothing.
  await page.clock.fastForward(20_000)
  await expect(kindRow(page, 'PLAN')).toBeVisible()
})

test('three deletes are one strip and one Undo, not three timers', async ({ page }) => {
  await page.clock.install()
  const accountId = await aDayOfCards(page, 'Window three', 2)

  await deleteRow(page, kindRow(page, 'PLAN'))
  await deleteRow(page, rowOf(page, 'Note 1'))
  await deleteRow(page, rowOf(page, 'Note 2'))
  await expect(strip(page)).toHaveCount(1)
  await expect(strip(page).getByRole('status')).toContainText('3 cards deleted')

  await strip(page).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => dayState(page, accountId), 'all three come back together').toEqual({ live: 3, deleted: 0 })
})

test('dismissing the strip closes it and accelerates nothing', async ({ page }) => {
  await page.clock.install()
  const accountId = await aDayOfCards(page, 'Window dismiss', 0)

  await deleteRow(page, kindRow(page, 'PLAN'))
  await strip(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(strip(page), 'the strip is gone').toHaveCount(0)
  expect(await dayState(page, accountId), 'and the card is not: closing it is not "yes, delete it now"').toEqual({
    live: 0,
    deleted: 1,
  })

  await page.clock.fastForward(16_000)
  await expect.poll(() => dayState(page, accountId), 'the clock was running underneath').toEqual({ live: 0, deleted: 0 })
})

test('a card whose window never ended is still there, in the deleted cards for its day', async ({ page }) => {
  await page.clock.install()
  const accountId = await aDayOfCards(page, 'Window closed', 0)

  await deleteRow(page, kindRow(page, 'PLAN'))
  await page.clock.fastForward(5_000)
  // The tab goes before zero. Nothing on the server was scheduled, so nothing fires (day 17 §2).
  await page.reload()
  await page.clock.fastForward(60_000)

  expect(await dayState(page, accountId)).toEqual({ live: 0, deleted: 1 })
  await deletedSection(page).getByRole('button', { name: '1 deleted card' }).click()
  await expect(deletedSection(page).locator('li')).toHaveCount(1)
})

test('a selection is destroyed in one press, and the dialog counts what goes', async ({ page }) => {
  const accountId = await aDayOfCards(page, 'Window bulk', 2)
  const { today } = todayAndYesterday()
  const day = await page.request.get(`/api/accounts/${accountId}/days/${today}`)
  const cards = ((await day.json()) as { cards: { id: string }[] }).cards
  for (const card of cards) expect((await page.request.delete(`/api/cards/${card.id}`)).ok()).toBe(true)
  await page.reload()

  await deletedSection(page).getByRole('button', { name: '3 deleted cards' }).click()
  const rows = deletedSection(page).locator('li')
  await expect(rows).toHaveCount(3)

  for (const index of [0, 1]) await rows.nth(index).getByRole('checkbox').check()
  await expect(deletedSection(page).getByText('2 selected')).toBeVisible()
  await deletedSection(page).getByRole('button', { name: 'Delete selected permanently…' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Delete 2 cards permanently?' })).toBeVisible()
  await expect(dialog.getByText(/This removes 2 cards/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete permanently', exact: true }).click()
  await dialogClosed(page)

  expect(await dayState(page, accountId), 'the two chosen are gone; the third is untouched').toEqual({
    live: 0,
    deleted: 1,
  })
})

test('a card that cannot be brought back says so, and the ones that can are back', async ({ page }) => {
  await page.clock.install()
  const accountId = await aDayOfCards(page, 'Window partial', 2)

  await deleteRow(page, rowOf(page, 'Note 1'))
  await deleteRow(page, rowOf(page, 'Note 2'))

  // One restore refuses. The others must still happen, and the screen must not claim otherwise.
  let refused = 0
  await page.route('**/api/cards/*/restore', (route) => {
    if (refused === 0) {
      refused += 1
      return route.fulfill({ status: 500, json: { error: 'no' } })
    }
    return route.fallback()
  })

  await strip(page).getByRole('button', { name: 'Undo' }).click()
  await expect(toastOf(page, 'card-deletion')).toHaveCount(1)
  await expect(toastOf(page, 'card-deletion')).toContainText('could not be brought back')
  await expect
    .poll(() => dayState(page, accountId), 'one came back; the other is still deleted, not destroyed')
    .toEqual({ live: 2, deleted: 1 })
})
