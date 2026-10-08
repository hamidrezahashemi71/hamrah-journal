import { expect, test, type Page } from '@playwright/test'

import { dialogClosed, openADay } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Restoring a backup that is not the newest** (14d, D-214) — the path he takes on the day an automatic
 * backup has already captured his mistake.
 *
 * This restores. Its reasoning is 12b-3's, from the other side: `bidi.spec.ts` serves the panel a backup so
 * that nothing is written, because a backup copies the whole e2e journal. That journal is now emptied at the
 * start of every run (D-199), and this is the one spec whose subject is the restore itself — so it runs one.
 * Workers are 1 (`playwright.config.ts`), so no other spec is writing while the journal is replaced, and what
 * it is replaced with is the journal of a moment ago less one note.
 *
 * **Still true once the suite runs four shards at a time** (D-293), and more strongly than before. A shard is
 * a whole `playwright test --shard=i/N` with `workers: 1` of its own, so the sentence above holds inside
 * whichever shard this lands in — and the journal it replaces is now `data-e2e/s<i>`, which no other shard
 * can see. That is the reason the suite was sharded rather than given more workers: this spec's assumption
 * did not have to be re-examined, only re-read.
 */

interface Taken {
  created_at: string
  accounts: number
  cards: number
  images: number
}

/**
 * A press of "Back up now" that really wrote one.
 *
 * **The `201` and `written` are both asserted** (21C): since the button skips a backup identical to the
 * newest, a press that answered `200` would be a press that saved nothing — and this spec needs two
 * backups holding two different journals to pick between. A card is written before each press, so each
 * has something to save; if that ever stops being true, this fails here rather than three assertions
 * later on a count that came back `undefined`.
 */
async function backUp(page: Page): Promise<Taken> {
  const response = await page.request.post('/api/backups')
  expect(response.status(), `the backup was written: ${await response.text()}`).toBe(201)
  const outcome = (await response.json()) as { written: boolean; result: Taken }
  expect(outcome.written, 'the press had something to save').toBe(true)
  return outcome.result
}

/** The English count, as `locale/en.ts` says it. */
const cardsText = (n: number): string => (n === 1 ? '1 card,' : `${String(n)} cards`)

/** Backups are named by the second; two in the same second are one backup (`store.ts`). */
async function nextSecond(): Promise<void> {
  const now = Math.floor(Date.now() / 1000)
  await expect.poll(() => Math.floor(Date.now() / 1000)).toBeGreaterThan(now)
}

test('he picks the backup from before the mistake, and gets exactly that journal back', async ({ page }) => {
  await openADay(page, 'Backup picker')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()

  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Before the mistake' })
  const good = await backUp(page)
  await nextSecond()
  await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'Wrong entry' })
  const newest = await backUp(page)
  expect(newest.cards).toBe(good.cards + 1)

  await page.goto('/#/accounts?backups')
  const rows = page.getByRole('list', { name: 'Backups to restore from' }).getByRole('listitem')
  // Newest first: the mistake, then the good one. Their minute can be the same; their counts are not.
  await expect(rows.nth(0)).toContainText(cardsText(newest.cards))
  await expect(rows.nth(1)).toContainText(cardsText(good.cards))
  await expect(rows.nth(1)).toContainText('Manual')

  await rows.nth(1).getByRole('button', { name: 'Restore' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('dd').nth(0), 'what goes: the journal now').toContainText(cardsText(newest.cards))
  await expect(dialog.locator('dd').nth(1), 'what comes back: the backup chosen').toContainText(cardsText(good.cards))
  await dialog.getByRole('button', { name: 'Replace the journal' }).click()
  await dialogClosed(page)

  await page.goto(`/#/accounts/${accountId}/${today.slice(0, 7)}?day=${today}`)
  await page.reload()
  const day = page.getByRole('tabpanel')
  await expect(day).toContainText('Before the mistake')
  await expect(day).not.toContainText('Wrong entry')

  // Both backups are still there to go back to — a restore takes nothing out of the rotation.
  await page.goto('/#/accounts?backups')
  await expect(rows.nth(0)).toContainText(cardsText(newest.cards))
})
