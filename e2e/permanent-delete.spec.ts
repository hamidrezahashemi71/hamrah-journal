import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { PNG_BASE64, dialogClosed, openADay } from './helpers.ts'
import { accountOnPage, goldPlan, loss, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Destroying a deleted card, from the one place it is offered** (14g, D-224).
 *
 * Two acts: a delete, then this — reached only from a deleted card's row. What the dialog states is checked against
 * the situation the test built, and what the confirm did is checked against the server and the disk.
 *
 * **Cannot see:** the ordering under failure — `permanent-delete.integration.test.ts` makes the delete fail on
 * purpose. The light theme and RTL come from the suite's projects.
 */

const deletedSection = (page: Page): Locator => page.getByRole('region', { name: 'Deleted cards on this day' })
const rowOf = (page: Page, hashtag: string): Locator => page.locator('ol > li').filter({ hasText: hashtag })

async function mediaRoot(page: Page): Promise<string> {
  return ((await (await page.request.get('/api/health')).json()) as { media_root: string }).media_root
}

async function uploadImage(page: Page, cardId: string, name: string): Promise<{ file_path: string; thumb_path: string | null }> {
  const response = await page.request.post(`/api/cards/${cardId}/images`, {
    multipart: { file: { name, mimeType: 'image/png', buffer: Buffer.from(PNG_BASE64, 'base64') } },
  })
  expect(response.status(), await response.text()).toBe(201)
  return (await response.json()) as { file_path: string; thumb_path: string | null }
}

/** Soft-delete through the API, reload, and open the day's deleted cards. */
async function deleteAndReveal(page: Page, id: string): Promise<Locator> {
  expect((await page.request.delete(`/api/cards/${id}`)).ok()).toBe(true)
  await page.reload()
  await deletedSection(page).getByRole('button', { name: /deleted card/ }).click()
  return deletedSection(page).locator('li').first()
}

test('the day’s own cards offer no permanent delete', async ({ page }) => {
  await openADay(page, 'No permanent on the day')
  await postCard(page, goldPlan(accountOnPage(page), todayAndYesterday().today, 439_000, 10))
  await page.reload()
  await expect(rowOf(page, '#plan')).toBeVisible()
  await expect(page.getByRole('button', { name: /permanently/i })).toHaveCount(0)
})

test('a deleted card with two screenshots is destroyed — the dialog counts them, and the files leave the disk', async ({ page }) => {
  await openADay(page, 'Destroy screenshots')
  const accountId = accountOnPage(page)
  const { id } = await postCard(page, { account_id: accountId, kind: 'ANALYSIS', day: todayAndYesterday().today, body: 'two charts' })
  const images = [await uploadImage(page, id, 'a.png'), await uploadImage(page, id, 'b.png')]
  const root = await mediaRoot(page)
  const files = images.flatMap((image) => [image.file_path, image.thumb_path]).filter((file) => file !== null)
  for (const file of files) expect(fs.existsSync(path.join(root, file))).toBe(true)

  const row = await deleteAndReveal(page, id)
  await row.getByRole('button', { name: 'Delete permanently…' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/This removes the card and its\s*2\s*images from the journal, including the image files on disk\./)).toBeVisible()
  await expect(dialog.locator('[data-backups-line]')).toHaveText(/kept backups? still hold it|No kept backup holds it/)
  await expect(dialog.getByText(/balance/)).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Delete permanently', exact: true }).click()
  await dialogClosed(page)
  await expect(deletedSection(page)).toHaveCount(0)
  expect((await page.request.get(`/api/cards/${id}/permanent-counts`)).status()).toBe(404)
  for (const file of files) expect(fs.existsSync(path.join(root, file)), file).toBe(false)

  const backup = await page.request.post('/api/backups')
  expect(backup.status(), 'a backup after the destroy completes').toBe(201)
})

test('a plan a trade was recorded from says the link will be lost — and Keep it keeps it', async ({ page }) => {
  await openADay(page, 'Destroy a plan')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const plan = await postCard(page, goldPlan(accountId, today, 439_000, 10))
  await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, from_plan_card_id: plan.id })

  const row = await deleteAndReveal(page, plan.id)
  await row.getByRole('button', { name: 'Delete permanently…' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/1\s*#trade\s*was recorded from this\s*#plan\. Its link to it will be lost, and cannot be put back\./)).toBeVisible()

  await dialog.getByRole('button', { name: 'Keep it' }).click()
  await dialogClosed(page)
  expect((await page.request.get(`/api/cards/${plan.id}/permanent-counts`)).status()).toBe(200)
})

/** §56, question 6: plans are *drawn from* an analysis, and the sentence says so — not "recorded from". */
test('an analysis two plans were drawn from says so in its own sentence', async ({ page }) => {
  await openADay(page, 'Destroy an analysis')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const analysis = await postCard(page, { account_id: accountId, kind: 'ANALYSIS', day: today, body: 'range, both sides' })
  await postCard(page, { ...goldPlan(accountId, today, 439_000, 10), analysis_card_id: analysis.id })
  await postCard(page, { ...goldPlan(accountId, today, 438_000, 10), analysis_card_id: analysis.id })

  const row = await deleteAndReveal(page, analysis.id)
  await row.getByRole('button', { name: 'Delete permanently…' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/2\s*#plan\s*were drawn from this\s*#analysis\. Their link to it will be lost, and cannot be put back\./)).toBeVisible()
  await expect(dialog.getByText(/recorded from/)).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Keep it' }).click()
  await dialogClosed(page)
})

test('a deleted #result is destroyed and the balance stays where the delete put it', async ({ page }) => {
  await openADay(page, 'Destroy a result')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const lost = await postCard(page, loss(accountId, today, 7_550))
  const balance = async (): Promise<number> =>
    ((await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { balance_minor: number }).balance_minor

  const row = await deleteAndReveal(page, lost.id)
  const afterDelete = await balance()
  await row.getByRole('button', { name: 'Delete permanently…' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('The balance does not change: it stopped counting this card when you deleted it.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete permanently', exact: true }).click()
  await dialogClosed(page)

  expect(await balance()).toBe(afterDelete)
})
