import { expect, test, type Page } from '@playwright/test'

import { accountByApi, openDayOf } from './account-api.ts'
import { toastOf } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«یادآور» on a #note** (FIELD-1C, D-587…D-590), against the real server: its loop runs the reminder pass in a test
 * run too (the guard's half is off, D-386), so a reminder set two seconds ahead really rings. The browser's
 * Notification is a stand-in recording what it was asked to show — whether it was allowed is the test's to say.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

/** The page's Notification, replaced before any script runs: `granted` or `denied`, and every one shown, kept. */
async function notifications(page: Page, permission: 'granted' | 'denied'): Promise<void> {
  await page.addInitScript((answer) => {
    const shown: [string, string][] = []
    Object.assign(window, { __shown: shown })
    class Stand {
      static permission = answer
      static requestPermission = (): Promise<string> => Promise.resolve(answer)
      constructor(title: string, options: { body: string }) { shown.push([title, options.body]) }
    }
    Object.defineProperty(window, 'Notification', { value: Stand, configurable: true })
  }, permission)
}
const shown = (page: Page): Promise<[string, string][]> => page.evaluate(() => (window as unknown as { __shown: [string, string][] }).__shown)

async function aNote(page: Page, accountId: string, day: string, body: string): Promise<string> {
  return (await postCard(page, { account_id: accountId, kind: 'NOTE', day, body })).id
}

test('a reminder set in a new note’s form is saved with it: the bell, the sidebar, no snooze before it rings, and seen', async ({ page }) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Reminder form', NO_RULES)
  await openDayOf(page, accountId, today)
  // The sidebar lists the open account's reminders (§70 Q3); its own words still name this note's line.
  const sidebar = page.locator('[data-sidebar-reminders]')
  const item = sidebar.locator('[data-reminder-item]').filter({ hasText: `Check the NFP plan before 16:30 ${accountId.slice(0, 8)}` })
  await expect(item).toHaveCount(0)
  // None yet: one small, faint line, a round «!» before it (UX-11 item 26).
  await expect(sidebar.locator('[data-reminders-empty] svg')).toHaveCount(1)

  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await page.keyboard.press('5')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Note').fill(`Check the NFP plan before 16:30 ${accountId.slice(0, 8)}\nand the rest`)
  await dialog.locator('[data-reminder-on]').check()
  await dialog.locator('[data-reminder-telegram]').uncheck()
  await page.keyboard.press('Control+Enter')
  await expect(dialog).toHaveCount(0)

  await expect(page.locator('[data-reminder-bell="pending"]')).toHaveCount(1)
  await expect(item).toHaveCount(1)
  await expect(item).not.toContainText('and the rest')

  // Not rung yet: there is nothing to snooze, and its own time stands (the reviewer's finding).
  await expect(item.locator('[data-reminder-snooze]')).toHaveCount(0)
  await expect(item.locator('[data-reminder-done]'), 'he has seen it — the word, not the stored state (UX-11 item 27)').toHaveText('Seen')
  await item.locator('[data-reminder-done]').click()
  await expect(item).toHaveCount(0)
  await expect(page.locator('[data-reminder-bell]')).toHaveCount(0)
})

test('a reminder rings in the browser once — allowed — and not again on a reload', async ({ page }) => {
  await notifications(page, 'granted')
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Reminder rings', NO_RULES)
  // Its own words: the other browser projects run this test on the same journal, and the sidebar lists every account's.
  const body = `Move the stop to break-even ${accountId.slice(0, 8)}`
  const note = await aNote(page, accountId, today, body)
  await openDayOf(page, accountId, today)
  const due = new Date(Date.now() + 2_000).toISOString()
  const set = await page.request.put(`/api/reminders/card/${note}`, { data: { due_at: due, repeat: 'none', channels: { browser: true, telegram: false } } })
  expect(set.status()).toBe(200)
  // The page reads its list again on being shown; here, on a reload, which also arms its one timer.
  await page.reload()

  await expect.poll(() => shown(page), { timeout: 20_000 }).toEqual([['Hamrah — reminder', body]])
  await expect(page.locator('[data-reminder-bell="fired"]')).toHaveCount(1)
  // Rung, it can be snoozed from the sidebar — ten minutes on — and the bell says so.
  const item = page.locator('[data-sidebar-reminders] [data-reminder-item]').filter({ hasText: body })
  await item.locator('[data-reminder-snooze]').click()
  await expect(item).toHaveAttribute('data-reminder-item', 'snoozed')
  await expect(page.locator('[data-reminder-bell="snoozed"]')).toHaveCount(1)

  await page.reload()
  await expect(page.locator('[data-reminder-bell="snoozed"]')).toHaveCount(1)
  await page.waitForTimeout(1_000)
  expect(await shown(page)).toEqual([])

  // Seen, so nothing of it rings ten minutes on: a ring is a write, and left snoozed it fell inside another spec's watch of this
  // same journal (BATCH 4's gate, 2026-12-02 01:39:05: `sim-one-window`'s «his journal untouched»).
  await item.locator('[data-reminder-done]').click()
  await expect(item).toHaveCount(0)
})

test('a browser that does not allow notifications shows none, and the dialog says so', async ({ page }) => {
  await notifications(page, 'denied')
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, 'Reminder denied', NO_RULES)
  await aNote(page, accountId, today, 'Denied')
  await openDayOf(page, accountId, today)
  await page.locator('[data-card-reminder]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-reminder-browser-note="denied"]')).toBeVisible()
  // Esc on an unchanged reminder closes at once; one ticked differently asks first (D-574).
  await dialog.locator('[data-reminder-repeat="daily"]').check()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-discard="keep"]')).toBeVisible()
  await page.locator('[data-discard="close"]').click()
  await expect(dialog).toHaveCount(0)
  expect(await shown(page)).toEqual([])
})

test('the sidebar lists the open account’s reminders only (§70 Q3)', async ({ page }) => {
  const { today } = todayAndYesterday()
  const held = await accountByApi(page, 'Reminder held', NO_RULES)
  const other = await accountByApi(page, 'Reminder other', NO_RULES)
  const body = `Held by one account ${held.slice(0, 8)}`
  const note = await aNote(page, held, today, body)
  const due = new Date(Date.now() + 3_600_000).toISOString()
  const set = await page.request.put(`/api/reminders/card/${note}`, { data: { due_at: due, repeat: 'none', channels: { browser: false, telegram: true } } })
  expect(set.status()).toBe(200)
  const item = page.locator('[data-sidebar-reminders] [data-reminder-item]').filter({ hasText: body })

  await openDayOf(page, other, today)
  await expect(page.locator('[data-sidebar-reminders]')).toBeVisible()
  await expect(item).toHaveCount(0)
  await openDayOf(page, held, today)
  await expect(item).toHaveCount(1)
})

test('a «دیده شد» the journal refuses is said, and the reminder stays (DS-2 item 00; the word since UX-11 item 27)', async ({ page }) => {
  const { today } = todayAndYesterday()
  const held = await accountByApi(page, 'Reminder refused', NO_RULES)
  const body = `Done refused ${held.slice(0, 8)}`
  const note = await aNote(page, held, today, body)
  const due = new Date(Date.now() + 3_600_000).toISOString()
  expect((await page.request.put(`/api/reminders/card/${note}`, { data: { due_at: due, repeat: 'none', channels: { browser: false, telegram: true } } })).status()).toBe(200)
  await page.route('**/api/reminders/*/done', (route) => route.fulfill({ status: 500, json: { error: 'internal error' } }))
  const item = page.locator('[data-sidebar-reminders] [data-reminder-item]').filter({ hasText: body })

  await openDayOf(page, held, today)
  await item.locator('[data-reminder-done]').click()
  await expect(toastOf(page, 'reminder-save')).toHaveAttribute('data-toast-tone', 'error')
  await expect(toastOf(page, 'reminder-save')).toContainText('The reminder was not saved.')
  await expect(item).toHaveCount(1)
})
