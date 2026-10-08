import { expect, test, type Page } from '@playwright/test'

/**
 * **The backup panel, folded and quiet** (UX-1 item 3, D-364). The header line stays — the last backup and its counts,
 * and "Back up now"; the list is one press away, and Restore one more. A failed daily backup is never folded away, and
 * the sidebar's Backups link (`#/accounts?backups`) arrives unfolded.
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

test('folded on arrival, with the last backup and "Back up now" still on its one line; Restore is two presses away', async ({ page }) => {
  await serve(page)
  await page.goto('/#/accounts')

  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'folded')
  await expect(panel(page)).toContainText('2 accounts, 40 cards, 12 screenshots')
  await expect(panel(page).getByRole('button', { name: 'Back up now' })).toBeVisible()
  await expect(restoreButtons(page)).toHaveCount(0)

  await panel(page).getByRole('button', { name: 'Backup', exact: true }).click()
  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'open')
  await restoreButtons(page).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('the Backups link arrives unfolded', async ({ page }) => {
  await serve(page)
  await page.goto('/#/accounts?backups')
  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'open')
  await expect(restoreButtons(page)).toHaveCount(1)
})

test('a failed daily backup holds it open — a problem is never folded away', async ({ page }) => {
  await serve(page, { day: '2026-09-12', at: '2026-09-12T09:00:00+03:30', message: 'disk full' })
  await page.goto('/#/accounts')
  await expect(panel(page)).toHaveAttribute('data-backup-panel', 'open')
  await expect(panel(page)).toContainText('disk full')
})
