import { expect, test, type Locator, type Page } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { openDb } from '../server/db/connection.ts'
import { dataPathsOf } from '../server/db/paths.ts'
import { WEB_ORIGIN } from '../server/dev/test-ports.ts'
import { applyAck, insertExecutorOrder } from '../server/repository/executor-orders.ts'
import { brokerStampIso } from '../shared/broker-clock.ts'
import type { GateRow } from '../shared/executor/send-gates.ts'
import { accountByApi, openDayOf } from './account-api.ts'
import { HARNESS_PINS } from './harness-pins.ts'
import { openSettings, saveSettings, toastOf, unfoldAll } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'
import { shardJournalRoot } from './seed-definitions.ts'

/**
 * **EXEC-1 on screen** (D-695…). The rules are the shared code's and the server's, held by their tests (S1–S10, the
 * protocol, the ledger, the lapse rule); this spec holds the screen. This run has no guard and no EA, so every
 * send is refused — exactly what the screen must then say. Its request folder is the shard's own (`HAMRAH_EXEC_FOLDER`),
 * never his MetaTrader folder (rule 18).
 *
 * - With the account's switch OFF a plan offers no «Send to MetaTrader»; ON, it does, and the dialog lists S1–S10 with
 *   the guard's, the EA's and S10's rows ✖ (RISK-FRAME-1 session 2, D-1209: no guard, so no leg is known), «Send» disabled, and the plan still saved — and his cancel conditions (UX-10C):
 *   the time's box and row, the price's box, how the time is kept, a price it cannot read as its box's own error.
 * - Settings → «Account»: the switch, the minutes a plan never sent stays open (UX-11 item 14, which retired the morning
 *   sweep and its dialog, D-1030), and the token — its last four only, once saved.
 * - A send MetaTrader answered unclearly (EXEC-SENT-1): what the card and S7 say of it, his two presses, and his «not there».
 *
 * Red-proofs, each against this file alone: the button drawn with the switch off; «Send» enabled over a ✖.
 */
// English, with the harness's pins.
test.use({ storageState: { cookies: [], origins: [{ origin: WEB_ORIGIN, localStorage: [{ name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS] }] } })

const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }
const PLAN = { kind: 'PLAN', timeframe: 'M5', body: 'buy the pullback', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5 } as const

async function switchOn(page: Page, accountId: string): Promise<void> {
  const response = await page.request.put(`/api/live/accounts/${accountId}/exec-rules`, { data: { executor_enabled: 1, plan_lapse_minutes: 60 } })
  expect(response.status()).toBe(200)
}

test('a plan offers «Send to MetaTrader» only while the switch is on, and the dialog refuses with every ✖ named', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Executor (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, { account_id: accountId, day: today, occurred_at: `${today}T10:28:00+03:30`, ...PLAN })
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const card = page.locator(`[data-card-id="${plan.id}"]`)
  await expect(card.locator('[data-plan-closure-control]')).toBeVisible() // the offer row is drawn — its send is not
  await expect(card.locator('[data-executor-send]')).toHaveCount(0)
  // UX-11 item 7 (D-1035): with nothing to send, «Record the trade» stays the card's primary (his plan-mode answer).
  await expect(card.locator('[data-record-place="primary"]')).toHaveCount(1)
  await expect(card.locator('[data-plan-offer] [data-record-place]')).toHaveCount(0)

  await switchOn(page, accountId)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  // The send is the primary now — «MetaTrader» beside a rocket, named in full — and the manual record the body's lesser place.
  await expect(card.getByRole('button', { name: 'Send to MetaTrader' })).toHaveText('MetaTrader')
  await expect(card.locator('[data-plan-offer] [data-record-place="offer"]')).toHaveCount(1)
  await expect(card.locator('[data-record-place="primary"]')).toHaveCount(0)
  await card.locator('[data-executor-send]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-send-gate]')).toHaveCount(10)
  await expect(dialog.locator('[data-send-gate="S1"]')).toHaveText('✓ The plan is complete')
  await expect(dialog.locator('[data-send-gate="S8"]')).toHaveText('✖ The guard is not reading this account')
  await expect(dialog.locator('[data-send-gate="S9"]')).toHaveText('✖ This account has no MetaTrader login')
  await expect(dialog.locator('[data-send-gate="S10"]')).toHaveText('✖ Not known — the guard has not read the day')
  await expect(dialog.locator('[data-executor-blocked]')).toHaveText('Nothing is sent while a row is ✖ — the plan stays saved.')
  await expect(dialog.locator('[data-executor-confirm]')).toBeDisabled()
  await expect(dialog.locator('[data-executor-preview]')).toContainText('4150.00')

  // UX-10C: his cancel conditions — the time always (untouched: today's rule), a Bid level offered on his journal. With
  // no guard reading the day the broker's clock is not known, so the time row is ✖ as well; how it is kept is not known.
  const conditions = dialog.locator('[data-executor-conditions]')
  await expect(conditions.locator('[data-executor-minutes]')).toBeVisible()
  await expect(conditions.locator('[data-executor-cancel-price]')).toBeVisible()
  await expect(conditions.locator('[data-send-condition="time"]')).toHaveText('✖ The broker’s clock is not known')
  await expect(conditions.locator('[data-send-condition="kind"]')).toHaveText('How the time is kept is not known — HamrahExecutor 1.02 says it')
  await conditions.locator('[data-executor-cancel-price]').fill('4160.505')
  await expect(conditions.getByRole('alert')).toHaveText('A price above zero, with at most 2 decimals')

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(card.locator('[data-executor-status]')).toHaveCount(0)
})

test('Settings → «Account» saves the switch and the lapse minutes; «Connections» shows the token masked, its eye and its copy', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const accountId = await accountByApi(page, `Exec settings (${testInfo.project.name})`, NO_RULES)
  // UX-6B (D-820): the switch and the lapse minutes (UX-11 item 14) are the account's rules, in «حساب», saved by its one «ذخیره».
  await openSettings(page, 'account', accountId)
  const rules = page.locator('[data-exec-rules]')
  await rules.locator('[data-exec-rule="executor_enabled"]').check()
  const minutes = rules.locator('[data-exec-rule="plan_lapse_minutes"]')
  await expect(minutes).toHaveValue('60')
  await minutes.fill('10')
  await expect(rules.getByRole('alert')).toHaveText('A whole number from 15 to 720')
  await minutes.fill('90')
  await saveSettings(page, 'account')
  const saved = await (await page.request.get(`/api/live/accounts/${accountId}/guard-settings`)).json() as Record<string, unknown>
  expect(saved).toMatchObject({ executor_enabled: 1, plan_lapse_minutes: 90 })

  // The EA's heartbeat and the token are a connection, in «اتصال‌ها», with the token's own show-once save.
  await openSettings(page, 'connections', accountId)
  const form = page.locator('[data-executor-token]')
  await expect(form.locator('[data-exec-heartbeat="none"]')).toHaveText('The executor is not running in MetaTrader')
  // The token is one file for the shard's journal: set by the other project's run, it shows masked — «New token» opens the box.
  const replace = form.locator('[data-secret-replace]')
  if (await replace.count() > 0) await replace.click()
  await form.locator('[data-exec-token]').fill('short')
  await form.locator('[data-exec-token-save]').click()
  await expect(form.getByRole('alert')).toContainText('The token was not saved')
  await form.locator('[data-exec-token]').fill('e2e-token-0123456789wxyz')
  await form.locator('[data-exec-token-save]').click()
  await expect(toastOf(page, 'executor-token')).toHaveCount(1)
  await expect(toastOf(page, 'executor-token')).toContainText('The token is saved.')
  // UX-7 item 1 (D-846): set, the box is gone — the token masked, its last four, an eye and a copy that read it on his press.
  const value = form.locator('[data-secret-value="executor"]')
  await expect(form.locator('[data-exec-token]')).toHaveCount(0)
  await expect(value).toHaveValue('••••••••wxyz')
  await form.locator('[data-secret-eye]').click()
  await expect(value).toHaveValue('e2e-token-0123456789wxyz')
  await form.locator('[data-secret-eye]').click()
  await expect(value).toHaveValue('••••••••wxyz')
  await form.locator('[data-secret-copy]').click()
  await expect(toastOf(page, 'secret-copy-executor').locator('[data-toast-text]')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('e2e-token-0123456789wxyz')
  // «New token»: the box again, saved once as before, and masked again after.
  await replace.click()
  await form.locator('[data-exec-token]').fill('e2e-token-9876543210abcd')
  await form.locator('[data-exec-token-save]').click()
  await expect(value).toHaveValue('••••••••abcd')
})

/**
 * **«لغو ساختاری» from the plan to the send** (PLAN-CANCEL-1A, his rulings of 2026-11-20): written on the plan, it is one
 * quiet line among the card's figures, the closed box names it, and «MetaTrader» opens with the plan's own «ساعت انقضا» and
 * level in the dialog's two boxes, each «From the plan» — his to change there, the plan's own fields never rewritten.
 */
test('a plan’s structural cancel and expiry: on the card, and in the send dialog’s boxes, from the plan', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Structural cancel (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, {
    account_id: accountId, day: today, occurred_at: `${today}T10:28:00+03:30`, ...PLAN,
    structural_cancel_price_scaled: 416_000, structural_cancel_reason: 'no pullback, no plan', plan_expiry_broker_minute: 13 * 60,
  })
  await switchOn(page, accountId)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const card = page.locator(`[data-card-id="${plan.id}"]`)
  await expect(card.locator('[data-plan-cancel-line]')).toContainText('Structural cancel: touch 4160.00 · until 13:00 broker time')
  await expect(card.locator('[data-plan-cancel-line]')).toContainText('no pullback, no plan')

  await card.locator('[data-executor-send]').click()
  const conditions = page.getByRole('dialog').locator('[data-executor-conditions]')
  await expect(conditions.locator('[data-executor-until]')).toHaveValue('13:00')
  await expect(conditions.locator('[data-executor-cancel-price]')).toHaveValue('4160.00')
  await expect(conditions).toContainText('From the plan')
  await conditions.locator('[data-executor-cancel-price]').fill('4161.00')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  const day = await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json() as { cards: { id: string; structural_cancel_price_scaled: number | null }[] }
  expect(day.cards.find((one) => one.id === plan.id)?.structural_cancel_price_scaled).toBe(416_000)
})

/** His 2026-11-24, on the plan given: sent a minute and a half ago, answered SEND_FAILED 10031 — written as the executor's pass leaves it. */
function seedDoubt(accountId: string, planId: string): { readonly id: string; readonly endedAt: string } {
  const now = Math.floor(Date.now() / 1000)
  const [sentAt, answeredAt, expiresAt] = [now - 90, now - 30, now + 50 * 60]
  const utc = (unix: number): string => new Date(unix * 1000).toISOString()
  const broker = (unix: number): string => brokerStampIso(unix + 2 * 3600)
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 8)
  const db = openDb(dataPathsOf(shardJournalRoot()).dbFile)
  try {
    insertExecutorOrder(db, {
      id, account_id: accountId, plan_card_id: planId, login: 53_270_668, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_000,
      expires_broker: broker(expiresAt), order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
      doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: broker(answeredAt), ended_cause: null,
      expires_at: utc(expiresAt), replaces: null, last_ack_n: 1, created_at: utc(sentAt), updated_at: utc(answeredAt),
    })
  } finally {
    db.close()
  }
  return { id, endedAt: broker(answeredAt).slice(11, 16) }
}

/** Every piece wholly inside the dialog, at its start and its end — whichever way the page runs. */
async function insideTheDialog(dialog: Locator, pieces: readonly Locator[]): Promise<void> {
  const frame = await dialog.boundingBox()
  if (frame === null) throw new Error('no dialog on the page')
  for (const piece of pieces) {
    const box = await piece.boundingBox()
    if (box === null) throw new Error('a piece of the row is not drawn')
    expect(box.x).toBeGreaterThanOrEqual(frame.x)
    expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width)
  }
}

/**
 * **A send MetaTrader answered unclearly, and his word on it** (EXEC-SENT-1, D-1106; the plan's §8). **What is real and what is
 * stubbed, said plainly:** a test run has no EA and no guard (D-386), so the doubt is put into this shard's own journal as the
 * executor's pass leaves one (`signal-history.spec.ts`' way). The presses, the route, the ledger, the card's line and S7's ✖
 * before and after are the real server's. Only the read that frees the plan cannot be made here: from his word on, the dialog's
 * next answer is given S7's ✓ in the browser — that a read without the mark gives it, and one with it never does, is
 * `settle-owner.integration.test.ts`'s and `settle-reads.integration.test.ts`'s.
 */
test('a doubt: S7 says what is known and carries his two presses, inside the dialog at 1280 and at 390; «not there» is recorded, and the line says by whom', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Doubt (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, { account_id: accountId, day: today, occurred_at: `${today}T10:28:00+03:30`, ...PLAN })
  const { endedAt } = seedDoubt(accountId, plan.id)
  await switchOn(page, accountId)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const card = page.locator(`[data-card-id="${plan.id}"]`)
  await expect(card.locator('[data-executor-status="REFUSED"]')).toHaveText(
    `Refused: MetaTrader had no connection to the broker’s server (code 10031) · ${endedAt} broker time — it may have been placed · the journal is looking for it (the deals are not read since)`)
  await expect(card.locator('[data-doubt-answer] button')).toHaveText(['It is in MetaTrader', 'It is not in MetaTrader'])

  await card.locator('[data-executor-send]').click()
  const dialog = page.getByRole('dialog')
  const s7 = dialog.locator('[data-send-gate="S7"]')
  await expect(s7).toHaveText('✖ MetaTrader gave no clear answer (MetaTrader had no connection to the broker’s server (code 10031)) — the order may have been placed. The journal is looking for it (the deals are not read since).')
  const answer = dialog.locator('[data-doubt-answer]')
  const [there, notThere] = [answer.locator('[data-doubt-there]'), answer.locator('[data-doubt-not-there]')]
  await expect(answer).toContainText('If it is in MetaTrader, or is not, say so:')

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await insideTheDialog(dialog, [s7, there, notThere])
    // Under the sentence, never beside it.
    const [sentence, press] = [await s7.boundingBox(), await there.boundingBox()]
    expect(press?.y ?? 0).toBeGreaterThanOrEqual((sentence?.y ?? 0) + (sentence?.height ?? 0))

    // «It is in MetaTrader» opens the number in place: digits only; Esc closes the field and leaves the dialog.
    await there.click()
    const number = answer.getByLabel('Order number in MetaTrader')
    await expect(number).toBeFocused()
    await expect(answer.locator('[data-doubt-record]')).toBeDisabled()
    await number.fill('#405 771 851')
    await expect(number).toHaveValue('405771851')
    await insideTheDialog(dialog, [number, answer.locator('[data-doubt-record]'), answer.locator('[data-doubt-cancel]')])
    if (width === 1280) {
      await number.press('Enter') // no read of MetaTrader in a test run: no order is this plan's
      await expect(answer.getByRole('alert')).toContainText('That order is not in the journal’s last deals read as this plan’s')
    }
    await number.press('Escape')
    await expect(answer.locator('[data-doubt-ticket]')).toHaveCount(0)
    await expect(there).toBeFocused()
    await expect(dialog).toBeVisible()
  }
  await page.setViewportSize({ width: 1280, height: 900 })

  await notThere.click()
  await expect(s7).toHaveText('✖ The journal reads MetaTrader once more before this plan is sent again — a few seconds')
  await expect(answer).toHaveCount(0)

  // The read that frees the plan: stubbed (above); the dialog asks for its rows again by itself.
  await page.route(`**/api/executor/plans/${plan.id}/preflight*`, async (route) => {
    const response = await route.fetch()
    const body = (await response.json()) as { verdict: { rows: GateRow[] } }
    const rows = body.verdict.rows.map((row): GateRow => (row.gate === 'S7' ? { gate: 'S7', pass: true, reason: { key: 'resend', last: 'NOT_PLACED' } } : row))
    await route.fulfill({ response, json: { ...body, verdict: { ...body.verdict, rows } } })
  })
  await expect(s7).toHaveText('✓ This plan’s last order was not placed — it can be sent again')

  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(card.locator('[data-executor-status="REFUSED"]')).toHaveText(/^Not placed — by your word \d{2}:\d{2}$/)
  await expect(card.locator('[data-doubt-answer]')).toHaveCount(0)
})

/** A placed order on the plan, sent ten minutes ago with «cancel if the Bid ≥ 4165.00» — as the executor's pass leaves one. */
function seedPlaced(accountId: string, planId: string): { readonly id: string; readonly endedAt: string; readonly end: () => void } {
  const now = Math.floor(Date.now() / 1000)
  const utc = (unix: number): string => new Date(unix * 1000).toISOString()
  const broker = (unix: number): string => brokerStampIso(unix + 2 * 3600)
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 8)
  const write = <Answer,>(work: (db: ReturnType<typeof openDb>) => Answer): Answer => {
    const db = openDb(dataPathsOf(shardJournalRoot()).dbFile)
    try {
      return work(db)
    } finally {
      db.close()
    }
  }
  write((db) => insertExecutorOrder(db, {
    id, account_id: accountId, plan_card_id: planId, login: 53_270_668, status: 'PLACED', refusal: null, retcode: null, risk_minor: 5_000,
    expires_broker: broker(now + 50 * 60), order_ticket: 'ORDER:405771851', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
    doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: '4165.00', cancel_when: 'GE', expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null,
    expires_at: utc(now + 50 * 60), replaces: null, last_ack_n: 1, created_at: utc(now - 600), updated_at: utc(now - 590),
  }))
  // The EA's answer, as the executor's pass files it: the Bid reached his price and the order is gone.
  const end = (): void => {
    const ended = write((db) => applyAck(db, id, 2, {
      id, status: 'REMOVED', at_broker: broker(now), order: '405771851', position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: 'PRICE',
    }, new Date().toISOString()))
    expect(ended, 'the order ended on the server').toBe(true)
  }
  return { id, endedAt: broker(now).slice(11, 16), end }
}

/**
 * **An order's end reaches the row in every density** (ORDER-END-1 part 1, the owner's defect of 2026-11-26: P-CSSP2's order removed
 * by its price, the compact row still drawing «لغو سفارش» six minutes on; D-1111). The end is written on the server, as the
 * executor's pass files the EA's answer (no EA in a test run, D-386); within seconds, with no reload and nothing pressed, the
 * primary changes face and the row says the end — folded and open in its line, compact in one mark whose name is that line.
 * Red-proofs, this file alone: the day's watch taken out (compact red, as on HEAD);
 * its `changed` not called (the day never re-read — red); the mark drawn for a live order, or as a block of its own (compact
 * red), or in every density (folded and open red).
 */
for (const density of ['Compact', 'Fold all', 'Unfold all'] as const) {
  test(`an order removed by its price: the primary changes face and the row says it, with no reload — ${density}`, async ({ page }, testInfo) => {
    const { today } = todayAndYesterday()
    const accountId = await accountByApi(page, `Order end ${density} (${testInfo.project.name})`, NO_RULES)
    const plan = await postCard(page, { account_id: accountId, day: today, occurred_at: `${today}T10:28:00+03:30`, ...PLAN })
    const order = seedPlaced(accountId, plan.id)
    await switchOn(page, accountId)
    await openDayOf(page, accountId, today)
    await page.getByRole('button', { name: density, exact: true }).click()
    const card = page.locator(`[data-card-id="${plan.id}"]`)
    await expect(card.locator('[data-executor-cancel]')).toHaveCount(1)
    await expect(card.locator('[data-executor-send]')).toHaveCount(0)
    await expect(card.locator('[data-order-end]')).toHaveCount(0)
    let loads = 0
    page.on('load', () => { loads += 1 })
    // One read at the day's level: no card asks for its own orders, whatever its density.
    const ownReads: string[] = []
    page.on('request', (request) => { if (/\/api\/executor\/plans\/[^/]+\/orders$/.test(new URL(request.url()).pathname)) ownReads.push(request.url()) })
    const reread = page.waitForRequest((request) => new URL(request.url()).pathname === `/api/accounts/${accountId}/open-plans`)

    order.end()
    await expect(card.locator('[data-executor-cancel]'), 'the cancel press is gone').toHaveCount(0)
    await expect(card.locator('[data-executor-send]'), 'the plan can be sent again').toHaveCount(1)
    const said = `Removed: the Bid reached 4165.00 · ${order.endedAt} broker time`
    if (density === 'Compact') {
      const mark = card.getByRole('img', { name: said, exact: true })
      await expect(mark).toBeVisible()
      await expect(mark).toHaveAttribute('data-order-end', 'REMOVED')
      await mark.hover()
      await expect(page.locator('[data-tooltip]').filter({ hasText: said }).first()).toBeVisible()
      // One row still: the mark takes no line of its own (D-1064).
      const header = await card.locator('[data-card-header]').boundingBox()
      expect(header?.height ?? 0, 'one row').toBeLessThanOrEqual(27)
    } else {
      await expect(card.locator('[data-executor-status="REMOVED"]')).toHaveText(said)
      await expect(card.locator('[data-order-end]'), 'the line says it: no mark').toHaveCount(0)
    }
    await reread // what the answer changed re-read the day, as any write does
    expect(ownReads, 'no card asked for its own orders').toEqual([])
    expect(loads, 'nothing was reloaded').toBe(0)
  })
}

/**
 * **«Duplicate» — a plan in one press** (PLAN-DUP-1, D-1116; the owner's rulings of 2026-11-25). What it writes and when it is
 * offered are the server's tests'; this holds the screen: the menu's first entry, the plan drawn under its source with EVERY
 * action of a plan at full use, the undo, and an ended plan's offer by the executor's own reader (real here, with no guard).
 * Red-proofs, this file alone: the entry after the tags; a nested row's send not drawn; the offer not asked (a live one open).
 */
const entryOf = async (page: Page, card: Locator): Promise<Locator> => {
  await card.locator('[data-card-chip]').hover()
  await card.locator('[data-card-menu]').click()
  return page.locator('[data-card-menu-content] [data-duplicate]')
}

test('«Duplicate»: the first entry of a plan’s «…», one press, a plan under it with every action of its own — and its undo', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Duplicate (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, { account_id: accountId, day: today, occurred_at: `${today}T00:01:00+03:30`, ...PLAN })
  await switchOn(page, accountId)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const source = page.locator(`[data-card-id="${plan.id}"]`)
  const entry = await entryOf(page, source)
  await expect(entry).toHaveText('Duplicate')
  // Over his tags, and over every command of the menu's own.
  expect(await page.locator('[data-card-menu-content]').evaluate((menu) => {
    const own = [...menu.children].filter((one) => !one.hasAttribute('data-card-menu-action') && one.getAttribute('role') !== 'separator')
    return own[0]?.hasAttribute('data-duplicate')
  })).toBe(true)
  await expect(entry).toHaveAttribute('data-duplicate', 'offered')
  const sends: string[] = []
  page.on('request', (request) => { if (/\/api\/executor\/plans\/[^/]+\/send$/.test(request.url())) sends.push(request.url()) })
  await entry.click()
  await expect(page.getByRole('dialog'), 'nothing opens').toHaveCount(0)
  const toast = page.locator('[data-toast]').filter({ hasText: 'The plan was duplicated' })
  await expect(toast.locator('[data-toast-action]')).toHaveText('Undo')

  const child = page.locator('ol > li[data-nest="1"]')
  await expect(child).toHaveCount(1)
  expect(await child.evaluate((row) => row.previousElementSibling?.getAttribute('data-card-id'))).toBe(plan.id)
  expect(sends, 'the press sends nothing').toEqual([])

  // Drawn smaller, offered whole: its send and its dialog's ten gates, its record, its closing, its own menu, its pencil.
  await unfoldAll(page)
  await child.locator('[data-card-chip]').hover()
  await expect(child.getByRole('button', { name: 'Send to MetaTrader' })).toHaveText('MetaTrader')
  await expect(child.locator('[data-plan-offer] [data-record-place="offer"]')).toHaveCount(1)
  await expect(child.locator('[data-plan-closure-control]')).toBeVisible()
  await child.locator('[data-executor-send]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('[data-send-gate]')).toHaveCount(10)
  await expect(dialog.locator('[data-executor-preview]')).toContainText('4150.00')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(await (await entryOf(page, child)).getAttribute('data-duplicate')).not.toBeNull()
  await page.keyboard.press('Escape')

  // Folded, it says its three prices (session 1's line), as its source does.
  await page.getByRole('button', { name: 'Fold all', exact: true }).click()
  await expect(child.locator('[data-price]')).toHaveText(['E 4150.00', 'SL 4140.00', 'TP 4170.00'])

  // A duplicate of the duplicate goes under the same source; «Undo» takes that one back, and only that one.
  await unfoldAll(page)
  await (await entryOf(page, child)).click()
  await expect(child).toHaveCount(2)
  await page.locator('[data-toast]').last().locator('[data-toast-action]').click()
  await expect(child).toHaveCount(1)
  await expect(source).toHaveCount(1)
})

test('«Duplicate» on a plan that ended: offered while no order of it is or may be live — shut, with its reason, otherwise', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `Duplicate ended (${testInfo.project.name})`, NO_RULES)
  const ended = async (minute: string): Promise<string> => {
    const plan = await postCard(page, { account_id: accountId, day: today, occurred_at: `${today}T00:0${minute}:00+03:30`, ...PLAN })
    expect((await page.request.post(`/api/cards/${plan.id}/withdrawal`)).status()).toBe(201)
    return plan.id
  }
  const [never, live] = [await ended('1'), await ended('2')]
  seedPlaced(accountId, live)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  const card = (id: string): Locator => page.locator(`[data-card-id="${id}"]`)

  const shut = await entryOf(page, card(live))
  await expect(shut).toHaveAttribute('data-duplicate', 'orders')
  await expect(shut).toHaveAttribute('aria-disabled', 'true')
  await expect(page.locator('[data-card-menu-content]')).toContainText('An order of this plan is in MetaTrader, or may be')
  await page.keyboard.press('Escape')

  const open = await entryOf(page, card(never))
  await expect(open).toHaveAttribute('data-duplicate', 'offered')
  await open.click()
  const made = page.locator('ol > li[data-nest="1"]')
  await expect(made).toHaveCount(1)
  // A new open plan; the old one stays closed.
  await expect(made.locator('[data-plan-closure-control]')).toBeVisible()
  await expect(card(never).locator('[data-plan-closure-control]')).toHaveCount(0)
})

/**
 * **The send dialog's two «روی چارت»** (CHART-1 commit 11, D-1135; PLAN-CANCEL-1B items 1–4): one beside the price condition
 * while it holds a level, one on the plan's invalidation's own read-only row — unticked by default (nothing stored), none
 * for an emptied price box. Every send here is refused (no login, no guard — S8, S9), and **a refused send writes nothing**:
 * the plan has no row of lines after it. The accepted send's write, inside `send()`'s transaction, is
 * `send-chart-lines.integration.test.ts`.
 */
test('the send dialog’s two «روی چارت»: beside the price level and on the invalidation’s row; ticking writes nothing, nor does a refused send', async ({ page }, testInfo) => {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, `On the chart (${testInfo.project.name})`, NO_RULES)
  const plan = await postCard(page, {
    account_id: accountId, day: today, occurred_at: `${today}T10:28:00+03:30`, ...PLAN,
    structural_cancel_price_scaled: 416_000, invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 413_500,
  })
  await switchOn(page, accountId)
  await openDayOf(page, accountId, today)
  await unfoldAll(page)
  await page.locator(`[data-card-id="${plan.id}"] [data-executor-send]`).click()
  const dialog = page.getByRole('dialog')
  const cancel = dialog.locator('[data-executor-on-chart="cancel"]')
  const inval = dialog.locator('[data-executor-on-chart="invalidation"]')
  await expect(cancel, 'the price box holds the plan’s level').toBeVisible()
  await expect(cancel).not.toBeChecked()
  await expect(dialog.locator('[data-executor-inval-row]')).toContainText('Void after fill: 4135.00 — the order does not carry it')
  await expect(inval).not.toBeChecked()
  await expect(dialog.getByLabel('On the chart')).toHaveCount(2)

  // No level in the box, no line to draw.
  const price = dialog.locator('[data-executor-cancel-price]')
  await price.fill('')
  await expect(cancel).toHaveCount(0)
  await price.fill('4160.00')
  await cancel.check()
  await inval.check()
  await expect(dialog.locator('[data-executor-confirm]'), 'refused here: S8, S9').toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  // The send itself, as the dialog would post it with both ticked: refused (409), and nothing written with it.
  const refused = await page.request.post(`/api/executor/plans/${plan.id}/send`, { data: { cancel_price: '4160.00', chart_lines: { cancel: true, invalidation: true } } })
  expect(refused.status(), await refused.text()).toBe(409)

  const db = openDb(dataPathsOf(shardJournalRoot()).dbFile)
  try {
    expect(db.prepare('SELECT card_id FROM plan_chart_lines WHERE card_id = ?').all(plan.id), 'nothing written by ticking, nor by a refused send').toEqual([])
  } finally {
    db.close()
  }
})
