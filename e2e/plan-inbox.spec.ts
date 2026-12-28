import { expect, test, type Page, type TestInfo } from '@playwright/test'

import type { Card } from '../shared/schemas/card.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { openExecutorDoor, type ExecutorDoor } from './executor-door.ts'
import { dialogClosed, unfoldAll } from './helpers.ts'
import { todayAndYesterday } from './journal-api.ts'
import { openPlanFolderDoor, type PlanFolderDoor } from './plan-folder-door.ts'
import { shardJournalRoot } from './seed-definitions.ts'

/**
 * **A plan file, from the folder to MetaTrader's door and back** (SCAN-2, D-1272) — the whole way, over the real reader, routes, ledger
 * and page (`plan-folder-door.ts`, `executor-door.ts`):
 *
 * - a file left in the folder is a row on today's page; its lots only lower the journal's own;
 * - «ذخیره و ارسال…» saves the plan and opens its send dialog; **closed, it sent nothing**: no request file, no order (R2);
 * - the file is not offered again — nor is its block under another name — and stays as it was in the folder;
 * - sent by his confirm and ended by its time, «تمدید…» opens the plan again with a new time and sends nothing by itself;
 * - «باز کردن در فرم» opens the plan form with the file's figures, and a save there takes the file too;
 * - «کنار گذاشتن» takes a row off, and the file stays;
 * - a press just after the expiry saves nothing.
 *
 * Red-proofs, this file alone: the row's save sending by itself; a taken file's row left ready. **Cannot see:** MetaTrader, and the
 * look's own beat (`after-guard.integration.test.ts`).
 */
const PRICES = ['symbol: XAUUSD', 'side: LONG', 'entry: 4150.00', 'stop: 4140.00', 'target: 4170.00']
const block = (login: number, day: string, ...more: string[]): string =>
  ['HAMRAH-PLAN 2', `login: ${String(login)}`, ...PRICES, `read_written_broker: ${day} 11:58:00`, ...more, 'END', ''].join('\n')

interface Stage { readonly accountId: string; readonly login: number; readonly day: string; readonly door: ExecutorDoor; readonly folder: PlanFolderDoor }

/** An account that sends, with 1 % a plan: on 10,000 and ten dollars of stop the journal's own size is 0.10. */
async function staged(page: Page, info: TestInfo, name: string, base: number): Promise<Stage> {
  const { today: day } = todayAndYesterday()
  const accountId = await accountByApi(page, `${name} (${info.project.name})`, { risk_pct_max_bp: 100, rr_min_hundredths: null })
  expect((await page.request.put(`/api/live/accounts/${accountId}/exec-rules`, { data: { executor_enabled: 1, plan_lapse_minutes: 60 } })).status()).toBe(200)
  const login = base + info.workerIndex * 100 + info.retry * 10 + (info.project.name.includes('rtl') ? 1 : 0)
  const root = shardJournalRoot()
  const door = await openExecutorDoor(page, { accountId, login, day, root })
  const folder = await openPlanFolderDoor(page, { accountId, day, root })
  return { accountId, login, day, door, folder }
}

async function cardsOf(page: Page, { accountId, day }: Stage): Promise<Card[]> {
  return ((await (await page.request.get(`/api/accounts/${accountId}/days/${day}`)).json()) as { cards: Card[] }).cards
}

test('a file becomes a row, saved and never sent by the press; sent by his confirm, ended by its time, and extended', async ({ page }, info) => {
  const stage = await staged(page, info, 'Plan folder', 7_400_000)
  const { login, day, door, folder } = stage
  expect((await page.request.post(`/api/day-context/accounts/${stage.accountId}/days/${day}`, { data: { context: 'UP', note: '', source: 'OWNER', symbol: 'XAUUSD' } })).ok()).toBe(true)
  const text = block(login, day, 'lots: 0.25', `expiry_broker: ${day} 13:30:00`)
  const file = folder.leave(text)
  await folder.look()
  expect(folder.row(file)?.state).toBe('READY')
  await openDayOf(page, stage.accountId, day)

  const row = page.locator('[data-ready-plan]')
  await expect(row).toHaveCount(1)
  await expect(row.locator('[data-ready-lots]'), 'the journal’s size, the lower').toHaveText('0.10')
  await expect(row.locator('[data-block-lots="JOURNAL"]')).toContainText(/0\.25.*0\.10/)
  await expect(row).toContainText('13:30')
  await expect(row.locator('[data-ready-figures]'), 'a buy with the structure; its own risk').toHaveText('Plan grade: A · Risk 1.00%')
  expect(await cardsOf(page, stage), 'a row is no plan').toEqual([])

  await row.locator('[data-ready-save]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-send-gate]')).toHaveCount(10)
  await expect(dialog.locator('[data-executor-confirm]')).toBeEnabled()
  const [plan, ...others] = await cardsOf(page, stage)
  if (plan === undefined) throw new Error('no plan was saved')
  expect(others).toEqual([])
  expect(plan).toMatchObject({ entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 10, plan_expiry_broker_minute: 810, grade: 'A', risk_pct_bp: 100 })
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  expect([door.requests(), door.orders(plan.id)], 'closed: no file, no order').toEqual([[], []])

  // Never offered twice: not by its own name, nor by another holding the same block — and the folder is as the program left it.
  await expect(row).toHaveCount(0)
  expect(folder.row(file)).toMatchObject({ state: 'TAKEN', card_id: plan.id })
  const again = folder.leave(text)
  await folder.look()
  expect([folder.row(file)?.state, folder.row(again)?.state]).toEqual(['TAKEN', 'SEEN_BEFORE'])
  await page.reload()
  await unfoldAll(page)
  await expect(page.locator(`[data-card-id="${plan.id}"]`)).toBeVisible()
  await expect(row).toHaveCount(0)
  expect(folder.files()).toEqual({ [file]: text, [again]: text })

  // His confirm sends it; MetaTrader ends it by its time.
  await page.locator('[data-executor-send]').click()
  await dialog.locator('[data-executor-confirm]').click()
  await dialogClosed(page)
  const [order] = door.orders(plan.id)
  if (order === undefined) throw new Error('no order')
  expect(door.requests()).toHaveLength(1)
  door.answers(order, 1, { status: 'PLACED', order: '70000041', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.10' })
  door.answers(order, 2, { status: 'EXPIRED', order: '70000041', at_broker: `${day}T11:59:30` })
  await page.reload()
  await unfoldAll(page)

  // «تمدید…» waits for a read of the day's deals made after that end, then the plan is open with the new time and its dialog open on it; nothing went to MetaTrader by that.
  await page.locator('[data-executor-extend]').click()
  await dialog.locator('[data-executor-extend-until]').fill('14:30')
  await dialog.locator('[data-executor-extend-confirm]').click()
  await expect(dialog.locator('[data-executor-extend-refused]')).toContainText('have not been read since the order ended')
  door.readsDealsAgain()
  await dialog.locator('[data-executor-extend-confirm]').click()
  await expect(dialog.locator('[data-send-gate]')).toHaveCount(10)
  expect((await cardsOf(page, stage)).map((card) => [card.id, card.plan_expiry_broker_minute])).toEqual([[plan.id, 870]])
  expect([door.requests().length, door.orders(plan.id).length], 'extended, not sent').toEqual([1, 1])
  await dialog.locator('[data-executor-confirm]').click()
  await dialogClosed(page)
  expect(door.orders(plan.id).map((one) => one.status).sort(), 'both of the door’s one second').toEqual(['EXPIRED', 'SENT'])
  folder.close()
  door.close()
})

test('a row opened in the form is taken by the form’s save; one set aside leaves its file', async ({ page }, info) => {
  const stage = await staged(page, info, 'Plan folder, the form', 7_500_000)
  const { login, day, door, folder } = stage
  const [first, second] = [folder.leave(block(login, day, 'lots: 0.05')), folder.leave(block(login, day, 'lots: 0.04'))]
  await folder.look()
  await openDayOf(page, stage.accountId, day)
  const rows = page.locator('[data-ready-plan]')
  await expect(rows).toHaveCount(2)
  await expect(rows.locator('[data-ready-lots]'), 'the newest first').toHaveText(['0.04', '0.05'])

  await rows.first().locator('[data-ready-form]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Entry', { exact: true })).toHaveValue('4150.00')
  await expect(dialog.getByLabel('Volume (lots)', { exact: true })).toHaveValue('0.04')
  await expect(dialog.locator('[data-outside="PLAN_FILE"]')).toBeVisible()
  await dialog.getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  await expect(rows).toHaveCount(1)
  const cards = await cardsOf(page, stage)
  expect(cards.map((card) => card.volume_lots_hundredths)).toEqual([4])
  expect(folder.row(second)).toMatchObject({ state: 'TAKEN', card_id: cards[0]?.id })

  await rows.locator('[data-ready-aside]').click()
  await expect(rows).toHaveCount(0)
  expect(folder.row(first)?.state).toBe('DISMISSED')
  await folder.look()
  expect(folder.row(first)?.state, 'and stays so').toBe('DISMISSED')
  expect(Object.keys(folder.files())).toEqual([first, second])
  expect(await cardsOf(page, stage)).toHaveLength(1)
  expect(door.requests(), 'nothing was sent').toEqual([])
  folder.close()
  door.close()
})

test('a press in the seconds after the plan’s expiry saves nothing, and says why', async ({ page }, info) => {
  const stage = await staged(page, info, 'Plan folder, too late', 7_800_000)
  const { login, day, door, folder } = stage
  folder.leave(block(login, day, `expiry_broker: ${day} 13:30:00`))
  await folder.look()
  await openDayOf(page, stage.accountId, day)
  const row = page.locator('[data-ready-plan]')
  await expect(row.locator('[data-ready-save]')).toHaveAttribute('aria-disabled', 'false')

  // The row looks at the clock every five seconds; the press comes before its next look.
  await page.clock.setFixedTime(new Date(`${day}T10:30:01Z`))
  await row.locator('[data-ready-save]').evaluate((press: HTMLElement) => { press.click() })
  await expect(row.locator('[data-ready-why]')).toHaveText('This plan’s expiry has passed.')
  await expect(row.locator('[data-ready-save]')).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect([await cardsOf(page, stage), door.requests()]).toEqual([[], []])
  folder.close()
  door.close()
})
