import { expect, test, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'

/**
 * **The backup panel** (UX-1 item 3, D-364) **on its own page** (UX-3 item 4, D-437). `#/backups` arrives unfolded — the
 * page is about nothing else. Folded, the header line stays — the last backup and its counts, and "Back up now"; the
 * list is one press away, and Restore one more. A failed daily backup is never folded away. And the accounts page
 * holds no backup panel: it is the sidebar's (its tools row, UX-11 item 24). The archived accounts' link came back to
 * this page's bar as an icon (item 25) — `archive-account.spec.ts` presses it.
 *
 * The backup state is served, not taken, for `bidi.spec.ts`'s reason: a real backup copies the whole e2e journal.
 */

const COUNTS = { accounts: 2, cards: 40, images: 12 }
const ENTRY = { name: 'backup-served', created_at: '2026-09-12T14:30:00+03:30', trigger: 'manual', ...COUNTS }

async function serve(page: Page, failure: { day: string; at: string; message: string } | null = null): Promise<void> {
  await page.route('**/api/backups', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    return route.fulfill({ json: { backup: ENTRY, journal: COUNTS } })
  })
  await page.route('**/api/backups/list', (route) =>
    route.fulfill({ json: { kept: 10, backups: [ENTRY], daily: { enabled: true, failure } } }),
  )
}

const panel = (page: Page) => page.locator('[data-backup-panel]')
const restoreButtons = (page: Page) => page.getByRole('list', { name: 'Backups to restore from' }).getByRole('button', { name: 'Restore' })

const fold = (page: Page) => panel(page).getByRole('button', { name: 'Backup', exact: true })

test('folded, the last backup and "Back up now" are still on its one line; Restore is two presses away', async ({ page }) => {
  await serve(page)
  await page.goto('/#/backups')
  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'open')
  await fold(page).click()

  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'folded')
  await expect(panel(page)).toContainText('2 accounts, 40 cards, 12 screenshots')
  await expect(panel(page).getByRole('button', { name: 'Back up now' })).toBeVisible()
  await expect(restoreButtons(page)).toHaveCount(0)

  await fold(page).click()
  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'open')
  await restoreButtons(page).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('the backups page arrives unfolded', async ({ page }) => {
  await serve(page)
  await page.goto('/#/backups')
  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'open')
  await expect(restoreButtons(page)).toHaveCount(1)
})

test('a failed daily backup holds it open — a problem is never folded away', async ({ page }) => {
  await serve(page, { day: '2026-09-12', at: '2026-09-12T09:00:00+03:30', message: 'disk full' })
  await page.goto('/#/backups')
  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'open')
  await expect(panel(page)).toContainText('disk full')
  // Not merely open on arrival, which this page always is: it cannot be folded.
  await expect(fold(page)).toBeDisabled()
})

test('the accounts page holds neither the backup panel nor a link to the archived accounts', async ({ page }, info) => {
  await serve(page)
  // An archived account, so the old "Archived accounts (n)" link would have had something to count.
  const archived = await accountByApi(page, `Accounts only — archived ${info.project.name}`, { risk_pct_max_bp: null, rr_min_hundredths: null })
  expect((await page.request.post(`/api/accounts/${archived}/archive`)).ok()).toBe(true)
  await accountByApi(page, `Accounts only — listed ${info.project.name}`, { risk_pct_max_bp: null, rr_min_hundredths: null })

  await page.goto('/#/accounts')
  await page.reload()
  const column = page.locator('[data-column]')
  await expect(column.getByRole('listitem').filter({ hasText: `Accounts only — listed ${info.project.name}` })).toBeVisible()
  await expect(panel(page)).toHaveCount(0)
  await expect(column.getByRole('button', { name: 'Back up now' })).toHaveCount(0)
  // The archived accounts' way in is an icon here now (UX-11 item 25): named, never a line of text in the page.
  await expect(column.getByText(/Archived accounts/)).toHaveCount(0)
  await expect(column.getByRole('link', { name: 'Archived accounts', exact: true })).toBeVisible()
})
