import { expect, test, type Locator, type Page } from '@playwright/test'

import type { CardImage } from '../shared/schemas/card-image.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { PNG_BASE64, toastOf, unfoldAll } from './helpers.ts'
import { loss, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Copying an `#analysis` and pasting it into another account, in the browser** (UX-4, D-469 … D-472).
 *
 * Thin on purpose (`scope-warden`): this holds only what needs a browser — the copy button is hidden until the row is
 * pointed at or focused and is reachable by keyboard; the paste control appears once a card is waiting and makes the
 * card where he is; the badge and the "copied from" line are on it; and a `#trade` or a `#result` offers no copy.
 *
 * **Cannot see:** that the copy's files are its own, that destroying the source leaves them, the refusals, the
 * restore — `server/http/card-copy.integration.test.ts` holds those against the disk. RTL comes from the suite's
 * projects; the Farsi words are the parity tests' and the owner's review's.
 */

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const rowOf = (page: Page, hashtag: string): Locator => page.locator('ol > li').filter({ hasText: hashtag })
const pasteButton = (page: Page): Locator => page.locator('[data-paste-card]')

async function uploadImage(page: Page, cardId: string, name: string): Promise<void> {
  const response = await page.request.post(`/api/cards/${cardId}/images`, {
    multipart: { file: { name, mimeType: 'image/png', buffer: Buffer.from(PNG_BASE64, 'base64') } },
  })
  expect(response.status(), await response.text()).toBe(201)
}

/**
 * Another account's day **without a reload** — the clipboard is the page's own state, and a reload empties it. The
 * day's read is awaited, because until it lands the list still shows the day he came from.
 */
async function switchTo(page: Page, accountId: string, day: string): Promise<void> {
  const read = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/accounts/${accountId}/days/${day}`)
  await page.evaluate((hash) => { window.location.hash = hash }, `#/accounts/${accountId}/${day.slice(0, 7)}?day=${day}`)
  await read
  await expect(page).toHaveURL(new RegExp(`/accounts/${accountId}/`))
}

async function dayOf(page: Page, accountId: string, day: string): Promise<{ cards: Card[]; images: Record<string, CardImage[]> }> {
  return (await (await page.request.get(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: Card[]; images: Record<string, CardImage[]> }
}

/** Account A with an AI's analysis carrying two screenshots, and an empty account B. */
async function twoAccounts(page: Page, label: string) {
  const { today } = todayAndYesterday()
  const from = await accountByApi(page, `${label} — from`, NO_RULES)
  const to = await accountByApi(page, `${label} — to`, NO_RULES)
  const source = await postCard(page, { account_id: from, kind: 'ANALYSIS', day: today, timeframe: 'H4', body: 'Gold holding the Asia low.', author: 'AI', author_source_id: CLAUDE })
  await uploadImage(page, source.id, 'h4.png')
  await uploadImage(page, source.id, 'm15.png')
  return { today, from, to, source, fromName: `${label} — from` }
}

/** The source 0029 seeds as `Claude`: a card names its AI by this id, and the badge reads the name off the Settings list. */
const CLAUDE = 'a15c0000-0000-4000-8000-000000000001'

test('an analysis is copied from one account and pasted into another, with its images, its badge and where it came from', async ({ page }) => {
  const { today, from, to, source, fromName } = await twoAccounts(page, 'Copy')
  await openDayOf(page, from, today)

  // Folded, as a day opens: the badge is on the one line that stays.
  const row = rowOf(page, '#analysis')
  await expect(row.locator('[data-author-badge]')).toHaveText('AI · Claude')
  await expect(pasteButton(page)).toHaveCount(0)

  // Hidden until the row is pointed at or holds focus — and reachable by keyboard, where focus is what shows it.
  const copy = row.locator('[data-card-copy]')
  await expect(row.locator('[data-card-actions]')).toHaveCSS('opacity', '0')
  await copy.focus()
  await expect(copy).toBeFocused()
  await expect(row.locator('[data-card-actions]')).toHaveCSS('opacity', '1')
  await expect(copy).toHaveAccessibleName('Copy card')
  await page.keyboard.press('Enter')

  // The card did not open, the icon says it is waiting, and the day's bar now offers the paste.
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(copy).toHaveAttribute('data-state', 'copied')
  await expect(pasteButton(page)).toHaveText('Paste card')
  await expect(pasteButton(page)).toHaveAttribute('title', 'Paste card — “Gold holding the Asia low.”')

  await switchTo(page, to, today)
  await expect(page.locator('ol > li')).toHaveCount(0)
  await pasteButton(page).click()

  const pasted = rowOf(page, '#analysis')
  await expect(pasted).toHaveCount(1)
  await expect(pasted.locator('[data-author-badge]')).toHaveText('AI · Claude')
  await unfoldAll(page)
  await expect(pasted).toContainText('Gold holding the Asia low.')
  await expect(pasted.locator('[data-copied-from]')).toHaveText(`Copied from ${fromName} · ${today}`)
  await expect(pasted.locator('img')).toHaveCount(2)
  for (const image of await pasted.locator('img').all()) {
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true)
  }

  // What the server holds: a second card, in the other account, and the first untouched.
  const there = await dayOf(page, to, today)
  expect(there.cards).toHaveLength(1)
  expect(there.cards[0]).toMatchObject({ kind: 'ANALYSIS', author: 'AI', author_source_id: CLAUDE, copied_from_account: fromName, copied_from_day: today })
  expect(there.cards[0]?.id).not.toBe(source.id)
  expect(there.images[there.cards[0]?.id ?? '']).toHaveLength(2)
  expect((await dayOf(page, from, today)).cards.map((card) => card.id)).toEqual([source.id])

  // Still waiting, so the same card can go into a third account: a second press pastes a second card here.
  await expect(pasteButton(page)).toBeEnabled()
  await pasteButton(page).click()
  await expect(rowOf(page, '#analysis')).toHaveCount(2)

  // A reload empties the clipboard: it is the page's own state and nothing stored (D-472).
  await page.reload()
  await expect(rowOf(page, '#analysis')).toHaveCount(2)
  await expect(pasteButton(page)).toHaveCount(0)
})

test('a #trade and a #result offer no copy; an #analysis and a #note do', async ({ page }) => {
  const { today } = todayAndYesterday()
  const account = await accountByApi(page, 'Copy — which kinds', NO_RULES)
  await postCard(page, { account_id: account, kind: 'ANALYSIS', day: today, body: 'A reading' })
  await postCard(page, { account_id: account, kind: 'NOTE', day: today, body: 'A note' })
  await postCard(page, { account_id: account, kind: 'TRADE', day: today, body: 'Words only' })
  await postCard(page, { account_id: account, kind: 'PLAN', day: today, body: 'Waiting for London' })
  await postCard(page, loss(account, today, 1_200))
  await openDayOf(page, account, today)

  await expect(page.locator('ol > li')).toHaveCount(5)
  await expect(rowOf(page, '#analysis').locator('[data-card-copy]')).toHaveCount(1)
  await expect(rowOf(page, '#note').locator('[data-card-copy]')).toHaveCount(1)
  for (const hashtag of ['#trade', '#result', '#plan']) {
    await expect(rowOf(page, hashtag).locator('[data-card-copy]'), hashtag).toHaveCount(0)
    // Its own actions are still there: only the copy is withheld.
    await expect(rowOf(page, hashtag).locator('[data-card-delete]'), hashtag).toHaveCount(1)
  }
  // A card of his own carries no badge and no "copied from".
  await expect(page.locator('[data-author-badge]')).toHaveCount(0)
  await expect(page.locator('[data-copied-from]')).toHaveCount(0)
})

test('pasting a card that was deleted since it was copied says so, pastes nothing, and stops offering it', async ({ page }) => {
  const { today, from, to, source } = await twoAccounts(page, 'Copy — gone')
  await openDayOf(page, from, today)
  await rowOf(page, '#analysis').locator('[data-card-copy]').click()
  await expect(pasteButton(page)).toBeVisible()

  expect((await page.request.delete(`/api/cards/${source.id}`)).ok()).toBe(true)
  await switchTo(page, to, today)
  await pasteButton(page).click()

  await expect(toastOf(page, 'card-paste')).toHaveCount(1)
  await expect(toastOf(page, 'card-paste').locator('[data-toast-text]')).toHaveText('The copied card is no longer there, so nothing was pasted.')
  await expect(pasteButton(page)).toHaveCount(0)
  await expect(page.locator('ol > li')).toHaveCount(0)
  expect((await dayOf(page, to, today)).cards).toEqual([])
})
