import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import { CANCEL_ANSWER_MS, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { keptRetcodeOf, markCancelRefused, replaceSpentCancel, spentCancelHolds } from '../repository/executor-cancels.ts'
import { countLiveOrders, getExecutorOrder } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { cancelByOwner } from './cancel.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A cancel that is refused or never answered, and his second press** (EXEC-CANCEL-1, D-1087; his note #N-86QQX item 1
 * and his rulings of 2026-11-23 14:34) — the journal's side; the EA is played by this file in a temp folder, never his
 * MetaTrader folder (rule 18). The live guard's fixture day, broker UTC+3; the order placed at noon.
 *
 * - **R1** a refusal is kept with MetaTrader's code, once; his press then writes a NEW cancel and swaps it in;
 * - **R2/R3** an open cancel refuses a second press — up to a millisecond before `CANCEL_ANSWER_MS`, and admits it at it;
 * - **R4/R5/R6** the late answers after his second press: a late REMOVED, a late refusal of the spent cancel, a fill;
 * - **R7** never while SENT (M2); **R8** what the journal believes of the order never changes with the bound;
 * - **R9** the swap only onto exactly the spent cancel, and the read before any file.
 *
 * Red-proofed against this file alone: his press refusing a spent cancel (R1); the swap without `cancel_id = @spentId`
 * (R9); the read before the file taken out (R9, a stale order); the bound's twin as a bare CAST (R9, a moment's
 * milliseconds); the swap keeping the spent id (R5); S7 reading a refused cancel as none (R8).
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let judged: JudgedDay | null
let accountId: string
let reported: unknown[]

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-cancel-retry-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  reported = []
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  judged = judgedOf(facts())
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  const beat = new Date(NOW.getTime() - 5_000)
  fs.utimesSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), beat, beat)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

function judgedOf(guard: GuardFacts, atMs = now.getTime(), dealt: readonly number[] = []): JudgedDay {
  const opening = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  return { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [opening, ...dealt.map((order) => ({ ...opening, order }))], dealsAtMs: atMs, atMs }
}

let serial = 0
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial, 3, 2, 3, 4, 5, 6, 7]) },
})
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const tick = (): void => { createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) }).tick() }
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const request = (name: string) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8'))
const cancels = (): string[] => requests().filter((name) => request(name)?.op !== 'PLACE')
const blank = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, id, at_broker: '2026-10-12T12:00:05', ...ack }))
}
const press = async (id: string): Promise<number> => (await app().request(`/api/executor/orders/${id}/cancel`, { method: 'POST' })).status
const row = (id: string): ExecutorOrder => {
  const found = getExecutorOrder(temp.db, id)
  if (found === null) throw new Error(`no order ${id}`)
  return found
}
const s7 = async (planId: string): Promise<string | undefined> => {
  const read = (await (await app().request(`/api/executor/plans/${planId}/preflight`)).json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
  return read.verdict.rows.find((one) => one.gate === 'S7')?.reason.key
}

/** A plan sent and answered PLACED at noon. */
async function placed(): Promise<ExecutorOrder> {
  const plan = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER)
  const response = await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  expect(response.status).toBe(201)
  const order = (await response.json()) as ExecutorOrder
  answer(order.id, 1, { status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
  tick()
  return row(order.id)
}

/** His «لغو سفارش» at noon, and MetaTrader's refusal of it — retcode 10031, no connection to the broker (2026-11-23). */
async function refused(): Promise<{ order: ExecutorOrder; first: string }> {
  const order = await placed()
  expect(await press(order.id)).toBe(201)
  const first = row(order.id).cancel_id ?? ''
  answer(first, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
  tick()
  return { order: row(order.id), first }
}

describe('R1 — a refused cancel, and his second press', () => {
  it('keeps the refusal with MetaTrader’s code, once; his press writes a NEW cancel naming the order and swaps it in', async () => {
    const { order, first } = await refused()
    expect(order).toMatchObject({ status: 'PLACED', cancel_id: first, cancel_reason: 'OWNER', cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })
    tick() // a second read finds nothing new
    expect(row(order.id)).toEqual(order)
    expect(cancels()).toHaveLength(1)

    now = new Date(NOW.getTime() + 3_000) // refused at once: nothing waits for the bound
    expect(await press(order.id)).toBe(201)
    const again = row(order.id)
    expect(again).toMatchObject({ status: 'PLACED', cancel_reason: 'OWNER', cancel_at: now.toISOString(), cancel_refusal: null, cancel_retcode: null })
    expect(again.cancel_id).not.toBe(first)
    expect(cancels()).toHaveLength(2)
    expect(request(`req-${String(LOGIN)}-${again.cancel_id ?? ''}.txt`)).toMatchObject({ op: 'CANCEL', target: order.id, reason: 'OWNER', created_broker: '2026-10-12T12:00:03' })
  })

  it('a refusal with no code, or one out of the column’s range, is kept all the same — with no code', async () => {
    const order = await placed()
    expect(await press(order.id)).toBe(201)
    const cancelId = row(order.id).cancel_id ?? ''
    answer(cancelId, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: -5 })
    tick()
    expect(row(order.id)).toMatchObject({ cancel_refusal: 'SEND_FAILED', cancel_retcode: null })
    expect(markCancelRefused(temp.db, cancelId, 'SEND_FAILED', 10_031, now.toISOString())).toBe(0) // once: never over a refusal
    // The code is kept only with a SEND_FAILED, and only inside the column's range.
    expect([keptRetcodeOf('SEND_FAILED', 10_031), keptRetcodeOf('SEND_FAILED', 2_147_483_647), keptRetcodeOf('SEND_FAILED', 2_147_483_648)]).toEqual([10_031, 2_147_483_647, null])
    expect([keptRetcodeOf('SEND_FAILED', 0), keptRetcodeOf('SEND_FAILED', 1.5), keptRetcodeOf('STALE', 10_031), keptRetcodeOf('SEND_FAILED', null)]).toEqual([null, null, null, null])
  })

  it('the journal’s own cancels refused with a final code — a closed plan’s, E-6’s — are not written again by the pass (EXEC-CANCEL-2: a retryable one is, journal-retry.integration.test.ts)', async () => {
    const order = await placed()
    temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run(now.toISOString(), order.plan_card_id)
    tick()
    const cancelId = row(order.id).cancel_id ?? ''
    expect(row(order.id).cancel_reason).toBe('PLAN_CLOSED')
    answer(cancelId, 1, { status: 'REFUSED', reason: 'DISABLED' })
    tick()
    now = new Date(NOW.getTime() + 60_000)
    tick()
    expect(row(order.id)).toMatchObject({ cancel_id: cancelId, cancel_refusal: 'DISABLED', cancel_retcode: null })
    expect(cancels()).toHaveLength(1)
  })
})

describe('R2 / R3 — one open cancel per order, for CANCEL_ANSWER_MS', () => {
  it('an open cancel refuses a second press, writing nothing — up to a millisecond before the bound; at it, a new one', async () => {
    const order = await placed()
    expect(await press(order.id)).toBe(201)
    const first = row(order.id).cancel_id
    expect(await press(order.id)).toBe(409)
    now = new Date(NOW.getTime() + CANCEL_ANSWER_MS - 1)
    expect(await press(order.id)).toBe(409)
    expect(cancels()).toHaveLength(1)
    expect(row(order.id).cancel_id).toBe(first)
    now = new Date(NOW.getTime() + CANCEL_ANSWER_MS)
    expect(await press(order.id)).toBe(201)
    expect(cancels()).toHaveLength(2)
    expect(row(order.id).cancel_id).not.toBe(first)
  })
})

describe('the late answers, after his second press', () => {
  async function pressedTwice(): Promise<{ order: ExecutorOrder; first: string; second: string }> {
    const { order, first } = await refused()
    now = new Date(NOW.getTime() + 3_000)
    expect(await press(order.id)).toBe(201)
    return { order, first, second: row(order.id).cancel_id ?? '' }
  }

  it('R4 — a late REMOVED of the order (the first cancel carried out after all): removed; the row keeps the second cancel', async () => {
    const { order, first, second } = await pressedTwice()
    answer(order.id, 2, { status: 'REMOVED', order: '385816903' })
    answer(first, 1, { status: 'REMOVED', order: '385816903' }) // on the cancel's own id: never read
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', cancel_id: second, cancel_refusal: null })
    answer(second, 1, { status: 'REMOVED' }) // the second finds nothing: REMOVED on its own id only
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', cancel_id: second, cancel_refusal: null, last_ack_n: 2 })
  })

  it('R5 — a late refusal of the spent cancel (STALE, read again) is never read as the second one’s', async () => {
    const { order, first, second } = await pressedTwice()
    fs.rmSync(path.join(folder, `ack-${String(LOGIN)}-${first}-1.txt`))
    answer(first, 1, { status: 'REFUSED', reason: 'STALE' })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', cancel_id: second, cancel_refusal: null, cancel_retcode: null })
  })

  it('R6 — a fill that overtook both: FILLED, S7 «plan-filled», and a press writes nothing', async () => {
    const { order, first, second } = await pressedTwice()
    answer(order.id, 2, { status: 'FILLED', order: '385816903', position: '385816903' })
    answer(first, 1, { status: 'REMOVED' })
    answer(second, 1, { status: 'REMOVED' })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'FILLED', cancel_id: second })
    expect(await s7(order.plan_card_id ?? '')).toBe('plan-filled')
    expect(await press(order.id)).toBe(409)
    expect(cancels()).toHaveLength(2)
  })
})

describe('R7 — never while SENT (M2)', () => {
  it('a press on an order still unanswered writes nothing', async () => {
    const plan = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER)
    const response = await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const order = (await response.json()) as ExecutorOrder
    now = new Date(NOW.getTime() + 10 * 60_000)
    expect(await press(order.id)).toBe(409)
    expect(cancels()).toEqual([])
  })
})

describe('R8 — the bound changes what he may press, never what the journal believes', () => {
  it('a spent cancel still holds S7 «plan-cancelling» and the account’s live count, and E-6 writes nothing for it', async () => {
    const order = await placed()
    expect(await press(order.id)).toBe(201)
    now = new Date(NOW.getTime() + CANCEL_ANSWER_MS + 1_000) // unanswered: spent
    expect(await s7(order.plan_card_id ?? '')).toBe('plan-cancelling')
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    expect(await s7(order.plan_card_id ?? '')).toBe('plan-cancelling') // refused: spent too
    expect(countLiveOrders(temp.db, accountId, now.toISOString())).toBe(1)
    judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }), now.getTime()) // a red day gate
    tick()
    expect(cancels()).toHaveLength(1)
  })
})

describe('R9 — the swap, onto exactly the spent cancel', () => {
  it('refuses an open cancel and a cancel the row no longer holds; the press reads before it writes any file', async () => {
    const order = await placed()
    expect(await press(order.id)).toBe(201)
    const open = row(order.id).cancel_id ?? ''
    const at = (ms: number) => ({ orderId: order.id, spentId: open, atMs: NOW.getTime() + ms })
    expect(spentCancelHolds(temp.db, at(CANCEL_ANSWER_MS - 1))).toBe(false)
    expect(replaceSpentCancel(temp.db, { ...at(CANCEL_ANSWER_MS - 1), newId: 'zzzzzzz1', at: NOW.toISOString() })).toBe(false)
    expect(replaceSpentCancel(temp.db, { ...at(CANCEL_ANSWER_MS), spentId: 'zzzzzzz0', newId: 'zzzzzzz1', at: NOW.toISOString() })).toBe(false)
    expect(row(order.id).cancel_id).toBe(open)
    expect(spentCancelHolds(temp.db, at(CANCEL_ANSWER_MS))).toBe(true)
    expect(cancels()).toHaveLength(1)
  })

  it('judges the bound to the millisecond the moment holds — never a hair early (ROUND, not a bare cast)', async () => {
    const order = await placed()
    now = new Date(NOW.getTime() + 441) // the cancel's moment ends .441Z, as his did
    expect(await press(order.id)).toBe(201)
    const at = (ms: number) => ({ orderId: order.id, spentId: row(order.id).cancel_id ?? '', atMs: NOW.getTime() + 441 + ms })
    expect(spentCancelHolds(temp.db, at(CANCEL_ANSWER_MS - 1))).toBe(false)
    expect(spentCancelHolds(temp.db, at(CANCEL_ANSWER_MS))).toBe(true)
  })

  it('a press on an order read before the row moved writes no file: the read before it refuses (a swapped cancel, an ended order)', async () => {
    const { order } = await refused()
    const stale = row(order.id) // refused: spent, as the page last read it
    now = new Date(NOW.getTime() + 3_000)
    expect(await press(order.id)).toBe(201) // the row moves on: a new open cancel
    expect(cancelByOwner(deps(), stale)).toEqual({ refused: 'not-live' })
    expect(cancels()).toHaveLength(2)
    answer(order.id, 2, { status: 'REMOVED', order: '385816903' }) // and then the order ends
    tick()
    expect(cancelByOwner(deps(), { ...stale, cancel_id: row(order.id).cancel_id })).toEqual({ refused: 'not-live' })
    expect(replaceSpentCancel(temp.db, { orderId: order.id, spentId: row(order.id).cancel_id ?? '', atMs: NOW.getTime() + CANCEL_ANSWER_MS * 4, newId: 'zzzzzzz1', at: now.toISOString() })).toBe(false)
    expect(cancels()).toHaveLength(2)
    expect(reported).toEqual([])
  })
})
