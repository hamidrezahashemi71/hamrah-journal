import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { dialogClosed } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **How a trade was taken, through the browser** (session 6): the setup, its entry checklist, "did I follow my plan?"
 * and the mistakes — set in the trade's form, seen on the folded day by scanning, and stored on the row as he chose.
 * And a mistake the live guard measured, taken in one click.
 *
 * Two tests, by `scope-warden`'s cap. The rules behind them are held where they are cheap to hold: the row and its
 * CHECKs (`migrate-trade-review`), what a sync may never write (`owner-columns`), the form's state (`reviewState`),
 * and every labelled control of the form against the row it saves (`display-vs-record.spec.ts`, through
 * `screen-vs-row.ts`).
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const dialog = (page: Page) => page.getByRole('dialog')
const box = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true })
const line = (page: Page) => page.locator('ol > li').filter({ hasText: '#trade' }).locator('[data-review-line]')

interface ReviewedRow {
  id: string
  setup_id: string | null
  checklist_answers: Record<string, string> | null
  plan_adherence: string | null
  mistake_tags: string[] | null
}

async function rowOf(page: Page, accountId: string, day: string, cardId: string): Promise<ReviewedRow | undefined> {
  const { cards } = (await (await page.request.get(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: ReviewedRow[] }
  return cards.find((card) => card.id === cardId)
}

test('a trade is tagged in its form, its folded row says setup · plan · mistakes, and a blank is never a "no"', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Trade review', NO_RULES)
  const trade = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Sweep of the Asian low', timeframe: null })
  await openDayOf(page, accountId, today)

  // --- A day opens folded, and the folded trade already says what is missing: a dash for each, and no mistake count.
  await expect(line(page)).toHaveCount(1)
  await expect(line(page)).toHaveText('Setup —·Plan —')
  await expect(line(page)).toHaveAttribute('data-review-setup', '')
  expect(await rowOf(page, accountId, today, trade.id)).toMatchObject({ setup_id: null, checklist_answers: null, plan_adherence: null, mistake_tags: null })

  // --- The form: no checklist until a setup that has one is chosen, and every select opens on "not answered".
  await page.locator('ol > li').filter({ hasText: '#trade' }).getByRole('button', { name: 'Edit' }).click()
  await expect(dialog(page)).toBeVisible()
  await expect(box(page, 'Setup')).toHaveValue('')
  await expect(box(page, 'Did I follow my plan?')).toHaveValue('')
  await expect(dialog(page).locator('[data-review="checklist"]')).toHaveCount(0)

  await box(page, 'Setup').selectOption({ label: 'No setup (discretionary)' })
  await expect(dialog(page).locator('[data-review="checklist"]')).toHaveCount(0)
  await box(page, 'Setup').selectOption({ label: 'SP2L v1.0' })
  await expect(dialog(page).locator('[data-review-item]')).toHaveCount(8)
  for (const item of await dialog(page).locator('[data-review-item]').all()) await expect(item).toHaveValue('')

  await box(page, 'M15 trend is with the trade').selectOption({ label: 'Yes' })
  await box(page, 'Inside the time window (09:30–12:00 New York)').selectOption({ label: 'No' })
  await box(page, 'Did I follow my plan?').selectOption({ label: 'Partly' })
  await box(page, 'Moved stop away').check()
  await box(page, 'Chased / entered late').check()
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await dialogClosed(page)

  // --- The row holds exactly what he chose: two answers and six items with no key, the tags in the registry's order.
  expect(await rowOf(page, accountId, today, trade.id)).toMatchObject({
    setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'],
  })
  // --- And the folded row says it, once.
  await expect(line(page)).toHaveCount(1)
  await expect(line(page)).toHaveText('Setup SP2L v1.0·Plan: partly·Mistakes 2')

  // --- Reopened, the form shows what the row holds — and an item he did not answer is still "not answered".
  await page.locator('ol > li').filter({ hasText: '#trade' }).getByRole('button', { name: 'Edit' }).click()
  await expect(box(page, 'Setup')).toHaveValue('SP2L@1.0')
  await expect(box(page, 'M15 trend is with the trade')).toHaveValue('YES')
  await expect(box(page, 'Inside the time window (09:30–12:00 New York)')).toHaveValue('NO')
  await expect(box(page, 'Not an EGAP')).toHaveValue('')
  await expect(box(page, 'Did I follow my plan?')).toHaveValue('PARTLY')
  await expect(box(page, 'Moved stop away')).toBeChecked()
  await expect(box(page, 'Oversized')).not.toBeChecked()
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)
})

/**
 * Which tags the guard offers is the server's answer (`mistakeProposals`, proved in its own tests and against stored
 * alerts in `owner-columns.integration.test.ts`): it needs an alert on the card's position, and a browser run has no
 * MetaTrader to fire one. So the proposal is stood in for here, on the day's own read — for as long as the card does
 * not carry the tag, as the server would — and the click, the write and what the page re-reads are the app's own.
 */
test('a mistake the guard measured is offered on the card and taken in one click — never applied before it', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Mistake proposal', NO_RULES)
  const trade = await postCard(page, { account_id: accountId, kind: 'TRADE', day: today, body: 'Recorded at the entry', timeframe: null, mistake_tags: ['CHASED'] })

  await page.route('**/api/accounts/*/days/*', async (route) => {
    const response = await route.fetch()
    const day = (await response.json()) as { cards: ReviewedRow[] }
    const held = day.cards.find((card) => card.id === trade.id)?.mistake_tags ?? []
    await route.fulfill({ response, json: { ...day, mistake_proposals: held.includes('MOVED_STOP') ? [] : [{ card_id: trade.id, mistake: 'MOVED_STOP', rule: 'R16' }] } })
  })
  await openDayOf(page, accountId, today)

  // A folded card keeps its actions: one button on the day, naming the tag and the rule that measured it.
  const proposal = page.locator('[data-mistake-proposal]')
  await expect(proposal).toHaveCount(1)
  await expect(proposal).toHaveText('Tag “Moved stop away” (R16)')
  await expect(line(page)).toHaveText('Setup —·Plan —·Mistakes 1')
  // Offered is not applied: the row still holds only the tag he gave it himself.
  expect((await rowOf(page, accountId, today, trade.id))?.mistake_tags).toEqual(['CHASED'])

  await proposal.click()

  // --- Taken: nothing left to offer, the tag is on the row beside his own, and the line counts both.
  await expect(page.locator('[data-mistake-proposal]')).toHaveCount(0)
  await expect(line(page)).toHaveText('Setup —·Plan —·Mistakes 2')
  expect(await rowOf(page, accountId, today, trade.id)).toMatchObject({ mistake_tags: ['CHASED', 'MOVED_STOP'], setup_id: null, plan_adherence: null })
})
