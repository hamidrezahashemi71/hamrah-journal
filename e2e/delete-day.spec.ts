import { expect, test, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'
import { dialogClosed, openADay } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **"Delete all" for the day** (UX-1 item 2, D-363). Icon-first at the day's foot (UX-11 item 32, D-1080); a confirmation that states the count;
 * then the very same fifteen-second window as a single delete — Undo brings every card back, and at zero every one is
 * gone for good. His one condition is checked on both sides of every step: **the day before, and the same day on
 * another account, are never touched.**
 */

const strip = (page: Page) => page.locator('[data-undo-strip]')

interface Held {
  live: number
  deleted: number
}

async function held(page: Page, accountId: string, day: string): Promise<Held> {
  const live = (await (await page.request.get(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: unknown[] }
  const deleted = (await (await page.request.get(`/api/accounts/${accountId}/days/${day}/deleted`)).json()) as unknown[]
  return { live: live.cards.length, deleted: deleted.length }
}

/** Today: two notes and a plan. The day before on the same account: one note. Today on another account: one note. */
async function aCrowdedDay(page: Page, name: string): Promise<{ accountId: string; otherId: string; today: string; yesterday: string }> {
  await openADay(page, name)
  const accountId = accountOnPage(page)
  const otherId = await accountByApi(page, `${name} — the other`, { risk_pct_max_bp: null, rr_min_hundredths: null })
  const { today, yesterday } = todayAndYesterday()
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'First' })
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Second' })
  await postCard(page, goldPlan(accountId, today, 439_000, 10))
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: yesterday, body: 'The day before' })
  await postCard(page, { account_id: otherId, kind: 'NOTE', day: today, body: 'Another account' })
  await page.reload()
  await expect(page.locator('article')).toHaveCount(3)
  return { accountId, otherId, today, yesterday }
}

async function untouched(page: Page, ids: { accountId: string; otherId: string; today: string; yesterday: string }): Promise<void> {
  expect(await held(page, ids.accountId, ids.yesterday), 'the day before').toEqual({ live: 1, deleted: 0 })
  expect(await held(page, ids.otherId, ids.today), 'the other account').toEqual({ live: 1, deleted: 0 })
}

test('the confirmation states the count, Undo brings all of them back, and nothing else is touched', async ({ page }) => {
  await page.clock.install()
  const ids = await aCrowdedDay(page, 'Delete the day')

  await page.getByRole('button', { name: 'Delete all 3 cards of this day…' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('This deletes 3 cards. They have no images.')
  await expect(dialog).toContainText('No card of another day or another account is deleted.')
  await expect(dialog).toContainText('You can undo it for 15 seconds')
  await dialog.getByRole('button', { name: 'Delete 3 cards' }).click()
  await dialogClosed(page)

  await expect(page.locator('article')).toHaveCount(0)
  await expect(strip(page).getByRole('status')).toContainText('3 cards deleted — gone for good in 15s')
  expect(await held(page, ids.accountId, ids.today)).toEqual({ live: 0, deleted: 3 })
  await untouched(page, ids)

  await page.clock.fastForward(10_000)
  await strip(page).getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('article')).toHaveCount(3)
  await expect.poll(() => held(page, ids.accountId, ids.today)).toEqual({ live: 3, deleted: 0 })
  await untouched(page, ids)
})

test('at zero every card of the day is gone for good, and only those', async ({ page }) => {
  await page.clock.install()
  const ids = await aCrowdedDay(page, 'Delete the day for good')

  await page.getByRole('button', { name: 'Delete all 3 cards of this day…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete 3 cards' }).click()
  await dialogClosed(page)

  await page.clock.fastForward(16_000)
  await expect(strip(page)).toHaveCount(0)
  await expect.poll(() => held(page, ids.accountId, ids.today)).toEqual({ live: 0, deleted: 0 })
  await untouched(page, ids)
  /** An empty day offers nothing to delete. */
  await expect(page.locator('[data-delete-day]')).toHaveCount(0)
})

test('"Keep" closes the confirmation and deletes nothing', async ({ page }) => {
  const ids = await aCrowdedDay(page, 'Keep the day')
  // At the day's foot, out of the sticky bar (UX-11 item 32, D-1080): below the day's last card.
  await expect(page.locator('[data-day-controls] [data-delete-day]')).toHaveCount(0)
  const lastCard = await page.locator('article').last().boundingBox()
  const deleteAll = await page.locator('[data-delete-day]').boundingBox()
  if (lastCard === null || deleteAll === null) throw new Error('not laid out')
  expect(deleteAll.y, '«Delete all» below the last card').toBeGreaterThanOrEqual(lastCard.y + lastCard.height)
  await page.getByRole('button', { name: 'Delete all 3 cards of this day…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Keep/ }).click()
  await dialogClosed(page)
  expect(await held(page, ids.accountId, ids.today)).toEqual({ live: 3, deleted: 0 })
})
