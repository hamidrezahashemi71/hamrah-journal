import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { PASTE_CONSENT_VERSION } from '../shared/scan/door-consent.ts'
import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { openExecutorDoor } from './executor-door.ts'
import { dialogClosed, toastOf, unfoldAll } from './helpers.ts'
import { todayAndYesterday } from './journal-api.ts'
import { openPlanFolderDoor } from './plan-folder-door.ts'
import { shardJournalRoot } from './seed-definitions.ts'

/**
 * **A block copied from the chat, pasted on today's page** (SCAN-2, D-1272) — the real clipboard and the real Ctrl+V, which no component
 * test has:
 *
 * - the plan form opens with the block's figures, both sizes said and the journal's, the lower, applied (R3); an old read warns and
 *   shuts nothing (R4); nothing is saved until he saves, and nothing is sent;
 * - a wrong line opens nothing and says which one; Ctrl+V while he types is that box's own;
 * - a pasted block that also waits in the folder is no longer offered there once its plan is saved.
 *
 * Red-proof, this file alone: the paste taken while he types.
 */
const block = (day: string, ...more: string[]): string =>
  ['HAMRAH-PLAN 2', 'symbol: XAUUSD', 'side: LONG', 'entry: 4150.00', 'stop: 4140.00', 'target: 4170.00', 'lots: 0.25', ...more, `read_written_broker: ${day} 11:50:00`, 'END', ''].join('\n')

const copy = (page: Page, text: string): Promise<void> => page.evaluate((copied) => navigator.clipboard.writeText(copied), text)

/** 1 % of 10,000 over ten dollars of stop: the journal's own size is 0.10. */
async function staged(page: Page, info: TestInfo, name: string, base: number) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  const { today: day } = todayAndYesterday()
  const accountId = await accountByApi(page, `${name} (${info.project.name})`, { risk_pct_max_bp: 100, rr_min_hundredths: null })
  const login = base + info.workerIndex * 100 + info.retry * 10 + (info.project.name.includes('rtl') ? 1 : 0)
  const root = shardJournalRoot()
  const door = await openExecutorDoor(page, { accountId, login, day, root })
  const folder = await openPlanFolderDoor(page, { accountId, day, root })
  const pressed = await page.request.put(`/api/scan/accounts/${accountId}/doors`, { data: { door: 'pastes', on: true, consent_version: PASTE_CONSENT_VERSION } })
  expect(pressed.status(), await pressed.text()).toBe(200)
  const cards = async (): Promise<Card[]> => ((await (await page.request.get(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: Card[] }).cards
  return { accountId, login, day, door, folder, cards }
}

test('Ctrl+V opens the plan form with the lower size and the read’s age, and saves nothing by itself', async ({ page }, info) => {
  const { accountId, login, day, door, folder, cards } = await staged(page, info, 'Pasted plan', 7_600_000)
  const text = block(day, `login: ${String(login)}`)
  const file = folder.leave(text)
  await folder.look()
  await openDayOf(page, accountId, day)
  await expect(page.locator('[data-ready-plan]')).toHaveCount(1)

  await copy(page, text)
  await page.keyboard.press('Control+V')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Entry', { exact: true })).toHaveValue('4150.00')
  await expect(dialog.getByLabel('Stop', { exact: true })).toHaveValue('4140.00')
  await expect(dialog.getByLabel('Target', { exact: true })).toHaveValue('4170.00')
  await expect(dialog.getByLabel('Volume (lots)', { exact: true })).toHaveValue('0.10')
  await expect(dialog.locator('[data-block-lots="JOURNAL"]')).toHaveText('Block 0.25 · journal 0.10 · applied: the journal’s (lower)')
  await expect(dialog.locator('[data-outside-age="stale"]')).toContainText('10 min ago')
  expect(await cards(), 'the form is open; nothing is saved').toEqual([])

  await dialog.getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  const [plan, ...others] = await cards()
  expect(others).toEqual([])
  expect(plan).toMatchObject({ kind: 'PLAN', symbol: 'XAUUSD', volume_lots_hundredths: 10, stop_price_scaled: 414_000 })
  await expect(page.locator('[data-ready-plan]'), 'its file is not offered beside it').toHaveCount(0)
  expect(folder.row(file)).toMatchObject({ state: 'TAKEN', card_id: plan?.id })
  expect(door.requests(), 'nothing was sent').toEqual([])
  await unfoldAll(page)
  await expect(page.locator(`[data-card-id="${String(plan?.id)}"]`)).toBeVisible()
  folder.close()
  door.close()
})

test('a block with a wrong line opens nothing and names it; Ctrl+V in a text box is that box’s own', async ({ page }, info) => {
  const { accountId, day, door, folder, cards } = await staged(page, info, 'Pasted plan refused', 7_700_000)
  await openDayOf(page, accountId, day)
  await copy(page, block(day).replace('stop: 4140.00', 'stop: 4,140.00'))
  await page.keyboard.press('Control+V')
  await expect(toastOf(page, 'plan-paste')).toContainText('line 5')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await copy(page, block(day))
  await page.evaluate(() => { const box = document.createElement('textarea'); box.id = 'his-own'; document.body.append(box); box.focus() })
  await page.keyboard.press('Control+V')
  await expect(page.locator('#his-own')).toHaveValue(/HAMRAH-PLAN 2/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await cards()).toEqual([])
  folder.close()
  door.close()
})
