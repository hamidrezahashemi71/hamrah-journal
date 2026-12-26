import { expect, test, type Locator, type Page } from '@playwright/test'

import type { Card } from '../shared/schemas/card.ts'
import type { Instrument } from '../shared/schemas/instrument.ts'
import { openExecutorDoor } from './executor-door.ts'
import { apply, readForm } from './form-cases.ts'
import { dialogClosed, openADay, pressAPlayIfAsked, pressCardAction, unfoldAll } from './helpers.ts'
import { accountOnPage } from './journal-api.ts'
import { newCardButton } from './kind-row.ts'
import { screenVsRow } from './screen-vs-row.ts'
import { shardJournalRoot } from './seed-definitions.ts'

/**
 * **A plan with two targets, written and read back** (PLAN-PARTS-2, D-1236) — what a component test cannot see:
 *
 * - «+ هدف دوم» sits on the target's own label line and moves nothing: no box of the form is a pixel away from where it was;
 * - Tab still runs entry → stop → target → the risk % while the plan has one target (S3), the press being before them;
 * - the pair saved is the pair the form showed, reopened as it was, and removed it is a one-target plan again;
 * - the send dialog closed writes nothing; confirmed once, it writes two request files (D-1238; `executor-door.ts`).
 *
 * Red-proofs, this file alone: the press given a height; the press after the prices in the tree; the columns left out of the
 * form's payload; the closed row keeping its columns; the dialog's confirm sending on its opening. The dialog's own figures and
 * refusals are the shared code's and the server's tests'. **Cannot see:** MetaTrader — its two orders are his hand tests'.
 */
const box = (page: Page, label: string): Locator => page.getByRole('dialog').getByLabel(label, { exact: true })

async function thePlan(page: Page): Promise<{ row: Card; instruments: Instrument[] }> {
  const account = accountOnPage(page)
  const day = /\d{4}-\d{2}-\d{2}/.exec(page.url())?.[0] ?? ''
  const { cards } = (await (await page.request.get(`/api/accounts/${account}/days/${day}`)).json()) as { cards: Card[] }
  expect(cards).toHaveLength(1)
  return { row: cards[0] as Card, instruments: (await (await page.request.get(`/api/accounts/${account}/instruments`)).json()) as Instrument[] }
}

async function aPlanForm(page: Page, name: string): Promise<void> {
  await openADay(page, name)
  await newCardButton(page, 'PLAN').click()
  await apply(page, { label: 'Notes', fill: 'Two targets' })
  await apply(page, { label: 'Symbol', select: 'XAUUSD' })
  await apply(page, { label: 'Direction', select: 'LONG' })
  await apply(page, { label: 'Entry', fill: '4150.00' })
}

test('the press takes no height and no place in the Tab order between the prices', async ({ page }) => {
  await aPlanForm(page, 'Two targets geometry')
  const add = page.locator('[data-target-two-add]')
  await box(page, 'Stop').fill('4140.00')
  await expect(box(page, 'Target'), 'the 1R target the form writes').toHaveValue('4160.00')
  await expect(add).toBeVisible()

  const places = async (): Promise<unknown> => page.getByRole('dialog').locator('input, textarea, select, [role="combobox"]').evaluateAll((all) => all.map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return [x, y, width, height].map(Math.round) }))
  const withPress = await places()
  await add.evaluate((press) => { (press.parentElement as HTMLElement).style.display = 'none' })
  // The line it hangs from holds no height; only its negative margin gives the group's gap back, so hiding it moves nothing.
  expect(await places()).toEqual(withPress)
  await add.evaluate((press) => { (press.parentElement as HTMLElement).style.display = '' })

  const [press, target] = await Promise.all([add.boundingBox(), box(page, 'Target').boundingBox()])
  if (press === null || target === null) throw new Error('not drawn')
  expect(press.y + press.height, 'over the target’s label line, clear of its box').toBeLessThanOrEqual(target.y + 1)
  expect(press.x, 'inside the target’s column').toBeGreaterThanOrEqual(target.x - 1)
  expect(press.x + press.width).toBeLessThanOrEqual(target.x + target.width + 1)

  await box(page, 'Entry').focus()
  for (const next of ['Stop', 'Target', 'Risk %']) {
    await page.keyboard.press('Tab')
    await expect(box(page, next)).toBeFocused()
  }
})

test('a pair is saved as the form showed it, reopens as it was, and removed is a one-target plan again', async ({ page }) => {
  await aPlanForm(page, 'Two targets saved')
  await box(page, 'Stop').fill('4140.00')
  await box(page, 'Volume (lots)').fill('0.17')
  await page.locator('[data-target-two-add]').click()
  await expect(box(page, 'Second target'), 'the caret goes where the press leads').toBeFocused()
  await expect(box(page, 'First half')).toHaveValue('0.09')
  await expect(page.locator('[data-second-half]')).toHaveText('0.08')

  // At the first target it is refused under its own box, and nothing is saved.
  await box(page, 'Second target').fill('4160.00')
  await pressAPlayIfAsked(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await expect(page.getByRole('dialog').getByRole('alert').filter({ hasText: 'The second target must be above the first.' })).toBeVisible()

  await box(page, 'Second target').fill('4170.00')
  const screen = await readForm(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  const saved = await thePlan(page)
  expect(saved.row).toMatchObject({ target2_price_scaled: 417_000, part1_lots_hundredths: 9, volume_lots_hundredths: 17 })
  expect(screenVsRow(screen, saved.row, saved.instruments)).toEqual([])

  await unfoldAll(page)
  await expect(page.locator('[data-plan-half="2"]')).toContainText('4170.00')
  await expect(page.locator('[data-order-strip]'), 'one order to copy per half').toHaveCount(2)

  await pressCardAction(page, page.locator('[data-card-id]').first(), 'Edit')
  await expect(box(page, 'Second target')).toHaveValue('4170.00')
  expect(screenVsRow(await readForm(page), saved.row, saved.instruments)).toEqual([])
  await page.locator('[data-target-two-remove]').click()
  await expect(box(page, 'Second target')).toHaveCount(0)
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await dialogClosed(page)
  expect((await thePlan(page)).row).toMatchObject({ target2_price_scaled: null, part1_lots_hundredths: null, volume_lots_hundredths: 17, target_price_scaled: 416_000 })
})

test('the send dialog shows both halves and their sum, inside it at 390 too: closed it writes nothing, confirmed once it writes two requests', async ({ page }, testInfo) => {
  await aPlanForm(page, 'Two targets sent')
  await box(page, 'Stop').fill('4140.00')
  await box(page, 'Volume (lots)').fill('0.17')
  await page.locator('[data-target-two-add]').click()
  await box(page, 'Second target').fill('4180.00')
  await pressAPlayIfAsked(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  expect((await page.request.put(`/api/live/accounts/${accountOnPage(page)}/exec-rules`, { data: { executor_enabled: 1, plan_lapse_minutes: 60 } })).status()).toBe(200)
  const { row } = await thePlan(page)
  const door = await openExecutorDoor(page, { accountId: accountOnPage(page), login: 7_100_000 + testInfo.workerIndex * 100 + testInfo.retry * 10 + (testInfo.project.name.includes('rtl') ? 1 : 0), day: row.day, root: shardJournalRoot() })
  await page.reload()
  await unfoldAll(page)
  await page.locator('[data-executor-send]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-executor-half="1"]')).toContainText(/4160\.00.*0\.09.*1\.00/)
  await expect(dialog.locator('[data-executor-half="2"]')).toContainText(/4180\.00.*0\.08.*3\.00.*83\.20/)
  await expect(dialog.locator('[data-executor-halves-sum]')).toContainText(/0\.17.*176\.80/)
  await expect(dialog.locator('[data-send-gate]')).toHaveCount(10)
  await expect(dialog.locator('[data-executor-blocked]'), 'every gate passes').toHaveCount(0)
  await expect(dialog.locator('[data-executor-confirm]')).toBeEnabled()

  await page.setViewportSize({ width: 390, height: 844 })
  const [table, frame] = await Promise.all([dialog.locator('[data-executor-halves]').boundingBox(), dialog.boundingBox()])
  if (table === null || frame === null) throw new Error('not drawn')
  expect(table.x).toBeGreaterThanOrEqual(frame.x)
  expect(table.x + table.width).toBeLessThanOrEqual(frame.x + frame.width)
  expect(await dialog.locator('[data-executor-halves]').evaluate((one) => one.scrollWidth - one.clientWidth), 'no column cut').toBe(0)
  const gaps = await dialog.locator('[data-executor-half="1"] bdi').evaluateAll((all) => {
    const boxes = all.map((one) => one.getBoundingClientRect()).sort((a, b) => a.x - b.x)
    return boxes.slice(1).map((one, index) => one.x - (boxes[index]?.right ?? 0))
  })
  expect(Math.min(...gaps), 'the figures stand apart').toBeGreaterThanOrEqual(6)

  // Nothing reaches the folder without the confirm (R2): the dialog opened, read its rows and is closed.
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.keyboard.press('Escape')
  await dialogClosed(page)
  expect([door.requests(), door.orders(row.id)], 'closed: no file, no order').toEqual([[], []])

  await page.locator('[data-executor-send]').click()
  await dialog.locator('[data-executor-confirm]').click()
  await dialogClosed(page)
  const [second, first] = door.orders(row.id)
  expect([first?.part, second?.part, second?.part_of], 'one confirm: both halves').toEqual([1, 2, first?.id])
  expect(door.requests()).toHaveLength(2)
  door.close()
})
