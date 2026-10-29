import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { dialogClosed, openADay, pasteImage, PNG_BASE64 } from './helpers.ts'
import { accountOnPage, goldPlan, openPlansOf, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **A deleted card can be taken back** (14e, D-218) — right away from the strip, or later from its own day.
 *
 * **Updated on day 17 §2, which the owner ruled reverses 14g §1 for the common case**: the strip now counts down and
 * the card is destroyed at zero, so the assertions that described 14e's strip — a Restore button, a pause while it is
 * pointed at, an expiry that only hid it — describe behaviour that no longer exists. They are rewritten here rather
 * than kept, because keeping them would mean not building what was ruled. What they were *about* is unchanged: a
 * deleted card comes back whole, from the strip or from its day.
 *
 * The incident was a `#plan` deleted by mistake while writing up the day, so the plan is the subject wherever a kind
 * has to be chosen. What each restore brings back is checked against the server, not only the screen.
 *
 * **Cannot see:** whether the balance in the header moves — `deleted-cards.integration.test.ts` holds the numbers,
 * and the owner's browser list watches them. The light theme and RTL come from the suite's projects.
 */

const rowOf = (page: Page, hashtag: string): Locator => page.locator('ol > li').filter({ hasText: hashtag })
const strip = (page: Page): Locator => page.locator('[data-undo-strip]')
const deletedSection = (page: Page): Locator => page.getByRole('region', { name: 'Deleted cards on this day' })

async function deleteFromRow(page: Page, row: Locator): Promise<void> {
  await row.getByRole('button', { name: 'Delete', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/You can restore it/)).toBeVisible()
  await expect(dialog.getByText('This cannot be undone.'), 'the card dialog no longer says it').toHaveCount(0)
  await dialog.getByRole('button', { name: 'Delete card' }).click()
  await dialogClosed(page)
}

async function aPlanOnToday(page: Page, name: string): Promise<{ accountId: string; id: string }> {
  await openADay(page, name)
  const accountId = accountOnPage(page)
  const { id } = await postCard(page, goldPlan(accountId, todayAndYesterday().today, 439_000, 10))
  await page.reload()
  await expect(rowOf(page, '#plan')).toBeVisible()
  return { accountId, id }
}

async function cardIdsOnToday(page: Page, accountId: string): Promise<string[]> {
  const response = await page.request.get(`/api/accounts/${accountId}/days/${todayAndYesterday().today}`)
  return ((await response.json()) as { cards: { id: string }[] }).cards.map((card) => card.id)
}

test('a normal day shows no deleted-cards control', async ({ page }) => {
  await aPlanOnToday(page, 'Nothing deleted')
  await expect(deletedSection(page)).toHaveCount(0)
  await expect(strip(page)).toHaveCount(0)
})

test('the strip offers a deleted plan back, and the plan returns — open again, in the same place', async ({ page }) => {
  const { accountId, id } = await aPlanOnToday(page, 'Undo a plan')
  // Open, as the server holds it — the «پلن‌های باز» strip that showed it left in UX-6A item 3 (D-811).
  expect((await openPlansOf(page, accountId)).map((plan) => plan.id)).toEqual([id])

  await deleteFromRow(page, rowOf(page, '#plan'))
  await expect(rowOf(page, '#plan')).toHaveCount(0)
  await expect(strip(page).getByRole('status')).toHaveText(/^Deleted #plan at \d{2}:\d{2} — gone for good in \d{1,2}s\.$/)
  expect(await cardIdsOnToday(page, accountId)).toEqual([])

  await strip(page).getByRole('button', { name: 'Undo' }).click()
  await expect(rowOf(page, '#plan')).toBeVisible()
  await expect(strip(page)).toHaveCount(0)
  await expect.poll(async () => (await openPlansOf(page, accountId)).map((plan) => plan.id)).toEqual([id])
  expect(await cardIdsOnToday(page, accountId)).toEqual([id])
})

test('the strip goes when he moves on, and the window keeps running underneath it', async ({ page }) => {
  await page.clock.install()
  await aPlanOnToday(page, 'Strip leaves')

  await deleteFromRow(page, rowOf(page, '#plan'))
  await expect(strip(page)).toBeVisible()
  await page.getByRole('button', { name: '#note' }).click()
  await expect(strip(page), 'a new card dialog is "something else"').toHaveCount(0)
  await page.keyboard.press('Escape')
  await dialogClosed(page)

  // Pointing at it holds nothing back any more (day 17 §2): the number on screen is the number of seconds he has.
  await postCard(page, goldPlan(accountOnPage(page), todayAndYesterday().today, 439_000, 10))
  await page.reload()
  await deleteFromRow(page, rowOf(page, '#plan'))
  await strip(page).hover()
  await page.clock.fastForward(16_000)
  await expect(strip(page)).toHaveCount(0)
})

test('a card deleted earlier is found on its own day, marked, and restored from there', async ({ page }) => {
  const { accountId, id } = await aPlanOnToday(page, 'Restore later')
  const deleted = await page.request.delete(`/api/cards/${id}`)
  expect(deleted.ok()).toBe(true)
  await page.reload()

  await expect(rowOf(page, '#plan')).toHaveCount(0)
  const control = deletedSection(page).getByRole('button', { name: '1 deleted card' })
  await expect(control).toHaveAttribute('aria-expanded', 'false')
  await expect(deletedSection(page).locator('li')).toHaveCount(0)

  await control.click()
  const shown = deletedSection(page).locator('li')
  await expect(shown).toHaveCount(1)
  await expect(shown.getByText('Deleted', { exact: true })).toBeVisible()
  await expect(shown.getByText('#plan')).toBeVisible()

  await shown.getByRole('button', { name: 'Restore' }).click()
  await expect(rowOf(page, '#plan')).toBeVisible()
  await expect(deletedSection(page)).toHaveCount(0)
  expect(await cardIdsOnToday(page, accountId)).toEqual([id])
})

test('a restored card has its screenshots back, and they load', async ({ page }) => {
  await openADay(page, 'Restore screenshots')
  await page.getByRole('button', { name: '#analysis' }).click()
  await page.getByLabel('Entry').fill('the chart I deleted')
  await pasteImage(page, PNG_BASE64, 'image/png', 'chart.png')
  await expect(page.locator('form img')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await dialogClosed(page)
  await expect(page.locator('ol li img')).toHaveCount(1)

  await rowOf(page, '#analysis').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByText(/This deletes the card and\s*1 image\./)).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete card' }).click()
  await dialogClosed(page)
  await expect(page.locator('ol li img')).toHaveCount(0)

  await strip(page).getByRole('button', { name: 'Undo' }).click()
  const image = page.locator('ol li img')
  await expect(image).toHaveCount(1)
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
})

test('Farsi offers the same way back', async ({ page }) => {
  await aPlanOnToday(page, 'Undo in Farsi')
  await page.evaluate((key) => { localStorage.setItem(key, 'fa') }, LANGUAGE_STORAGE_KEY)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa')

  await rowOf(page, '#plan').getByRole('button', { name: 'حذف', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'حذف کارت' }).click()
  await dialogClosed(page)
  await expect(strip(page).getByRole('status')).toContainText('حذف شد')

  await strip(page).getByRole('button', { name: 'بازگردانی' }).click()  // Undo, in the approved word (§17)
  await expect(rowOf(page, '#plan')).toBeVisible()
})
