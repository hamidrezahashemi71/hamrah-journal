import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The last account, and archiving one** (UX-1 item 4, D-365, D-366). The app always opened on the first account ever
 * created — the old Alpari his broker closed. Now it opens on the one he used last. And an account can be archived: it
 * leaves the list, keeps every card, is shown on `#/archived` with no badge, and comes back whole.
 *
 * **UX-3:** archiving asks first (D-439) — "Cancel" archives nothing — and the way to the archived accounts is the
 * sidebar's item; the accounts page no longer repeats it under the list (D-437).
 */

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const rowOf = (page: Page, id: string) => page.locator(`[data-account-row="${id}"]`)

async function landedOn(page: Page): Promise<string> {
  await page.goto('/')
  await expect(page).toHaveURL(/#\/accounts\/[^/]+\/\d{4}-\d{2}/)
  return /#\/accounts\/([^/]+)\//.exec(page.url())?.[1] ?? ''
}

test('an empty address opens the account used last, not the oldest', async ({ page }) => {
  await accountByApi(page, 'Landing — one', NO_RULES)
  await accountByApi(page, 'Landing — two', NO_RULES)
  /**
   * The one the list does NOT put first — `created_at` has whole seconds, so two accounts made in one second are
   * ordered by id, and "the newer one" is a coin toss. Landing on the first would pass by luck half the time.
   */
  const listed = (await (await page.request.get('/api/accounts')).json()) as { id: string; archived_at: string | null }[]
  const notFirst = listed.filter((account) => account.archived_at === null).at(-1)?.id ?? ''
  expect(notFirst).not.toBe(listed.find((account) => account.archived_at === null)?.id)
  await openDayOf(page, notFirst, todayAndYesterday().today)

  expect(await landedOn(page)).toBe(notFirst)
})

test('archiving asks first, then moves an account to its own page with every card, and "Back to accounts" puts it back', async ({ page }) => {
  const kept = await accountByApi(page, 'Archive — kept', NO_RULES)
  const { today } = todayAndYesterday()
  await postCard(page, { account_id: kept, kind: 'NOTE', day: today, body: 'Still here after the archive' })

  await page.goto('/#/accounts')
  const archivedAt = async (): Promise<string | null | undefined> =>
    ((await (await page.request.get('/api/accounts')).json()) as { id: string; archived_at: string | null }[]).find((account) => account.id === kept)?.archived_at
  const dialog = page.getByRole('dialog')

  // One press only asks. "Cancel" archives nothing: the row is still there, and so says the server.
  await rowOf(page, kept).getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(dialog.getByRole('heading')).toHaveText('Archive Archive — kept?')
  await expect(dialog).toContainText('It moves to Archived accounts with all its cards and images. You can put it back any time.')
  expect(await archivedAt(), 'nothing is archived by the first press').toBeNull()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(rowOf(page, kept)).toBeVisible()
  expect(await archivedAt(), 'nor by "Cancel"').toBeNull()

  await rowOf(page, kept).getByRole('button', { name: 'Archive', exact: true }).click()
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(rowOf(page, kept)).toHaveCount(0)

  // The archived accounts are reached from this page's bar, an icon named by its tooltip (UX-11 item 25, D-1069) — no
  // longer the sidebar's item.
  await expect(page.getByRole('navigation', { name: 'Journal navigation' }).getByRole('link', { name: 'Archived accounts' })).toHaveCount(0)
  await page.locator('[data-column]').getByRole('link', { name: 'Archived accounts', exact: true }).click()
  await expect(page).toHaveURL(/#\/archived$/)
  const row = rowOf(page, kept)
  await expect(row).toContainText('Archive — kept')
  await expect(row).toContainText(`archived ${today}`)
  await expect(row.locator('[data-reconcile]'), 'an archived account shows no badge').toHaveCount(0)
  await expect(row.getByRole('button', { name: 'Delete', exact: true }), 'and offers no delete').toHaveCount(0)

  const day = (await (await page.request.get(`/api/accounts/${kept}/days/${today}`)).json()) as { cards: { body: string }[] }
  expect(day.cards.map((card) => card.body)).toEqual(['Still here after the archive'])

  await row.getByRole('button', { name: 'Back to accounts' }).click()
  await expect(rowOf(page, kept)).toHaveCount(0)
  await page.goto('/#/accounts')
  await expect(rowOf(page, kept)).toBeVisible()
})

test('an archived account is never landed on, even when it was the last one used', async ({ page }) => {
  const used = await accountByApi(page, 'Landing — archived', NO_RULES)
  await openDayOf(page, used, todayAndYesterday().today)
  expect((await page.request.post(`/api/accounts/${used}/archive`)).ok()).toBe(true)

  expect(await landedOn(page)).not.toBe(used)
})
