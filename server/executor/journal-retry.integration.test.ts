import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatAck, formatHeartbeat, type Ack, type CancelRefusalCode } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { journalTakeHolds, takeForJournal, type JournalTake } from '../repository/executor-cancels.ts'
import { getExecutorOrder } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **The journal's own refused cancel and its next try — the ledger's half** (EXEC-CANCEL-2 commit A, D-1100; 0085): the swap
 * admits a try only onto exactly the spent cancel of the journal's, and his press takes the row's place with its try
 * cleared. The EA is played by this file in a temp folder, never his MetaTrader folder (rule 18). The pass's tries — J1 to
 * J18 of the plan's §7.2 — join this file with commit B.
 *
 * Red-proofed against this file alone: the WHERE without `cancel_id = @spentId` (J14, mandatory); without its ceiling
 * (`@tryNo BETWEEN 2 AND 4`: the fifth try reaches the table and throws); `cancel_try = NULL` dropped from
 * `replaceSpentCancel`, and `cancel_reason <> 'OWNER'` dropped from the WHERE (J7, mandatory). Not red-proofable here: the
 * millisecond fragment's `ROUND` (shared with `SPENT`) — on SQLite 3.53.4 `unixepoch(…, 'subsec') * 1000` is exact for every
 * millisecond tried, so a bare cast reads the same; it is kept as the defence D-1087 chose.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let accountId: string
let reported: unknown[]

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-journal-retry-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  reported = []
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  const beat = new Date(NOW.getTime() - 5_000)
  fs.utimesSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), beat, beat)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

function judgedOf(atMs = now.getTime()): JudgedDay {
  const opening = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  return { accountId, facts: facts(), evaluation: evaluate(facts(), []), deals: [opening], dealsAtMs: atMs, atMs }
}

let serial = 0
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judgedOf(), now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial % 256, Math.floor(serial / 256), 7, 3, 4, 5, 6, 7]) },
})
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES }))
const tick = (): void => { createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) }).tick() }
const at = (ms: number): void => { now = new Date(NOW.getTime() + ms) }
const blank = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, id, at_broker: '2026-10-12T12:00:05', ...ack }))
}
const row = (id: string): ExecutorOrder => {
  const found = getExecutorOrder(temp.db, id)
  if (found === null) throw new Error(`no order ${id}`)
  return found
}
const press = async (id: string): Promise<number> => (await app().request(`/api/executor/orders/${id}/cancel`, { method: 'POST' })).status

/** A plan sent and answered PLACED at noon. */
async function placed(): Promise<ExecutorOrder> {
  const plan = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER)
  const response = await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  expect(response.status).toBe(201)
  const order = (await response.json()) as ExecutorOrder
  answer(order.id, 1, { status: 'PLACED', order: '405048097', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
  tick()
  return row(order.id)
}
/** MetaTrader refuses the row's cancel now — 10031 by default, no connection to the broker (2026-11-23). */
const refuse = (order: ExecutorOrder, code: CancelRefusalCode = 'SEND_FAILED', retcode: number | null = 10_031): void => {
  answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: code, code: retcode })
}

/** A closed plan's cancel, written at noon and refused at once (10031): try 1 of 4. */
async function refusedOnce(): Promise<ExecutorOrder> {
  const order = await placed()
  temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run(now.toISOString(), order.plan_card_id)
  tick()
  expect(row(order.id)).toMatchObject({ cancel_reason: 'PLAN_CLOSED', cancel_try: null })
  refuse(order)
  tick()
  return row(order.id)
}

/** The take that follows a refused first cancel of the journal's, judged at its due moment. */
const takeAfter = (spent: ExecutorOrder): JournalTake => ({
  orderId: spent.id, spentId: spent.cancel_id ?? '', spentReason: spent.cancel_reason ?? 'PLAN_CLOSED', spentTry: spent.cancel_try,
  afterMs: 15_000, atMs: Date.parse(spent.cancel_at ?? '') + 15_000, tryNo: (spent.cancel_try ?? 1) + 1, reason: 'PLAN_CLOSED',
})
const swap = (take: JournalTake, newId = 'zzzzzzz1'): boolean => takeForJournal(temp.db, { ...take, newId, at: new Date(take.atMs).toISOString() })

describe('J14 — the swap onto exactly the spent try (mandatory red-proof)', () => {
  it('a moment early, another id, reason or try, a bad next try, his reason: false — and the row untouched', async () => {
    at(441) // a moment with milliseconds, as his was: the wait is judged to the millisecond it holds
    const spent = await refusedOnce()
    const take = takeAfter(spent)
    expect(journalTakeHolds(temp.db, { ...take, atMs: take.atMs - 1 })).toBe(false)
    expect(swap({ ...take, spentId: 'zzzzzzz0' })).toBe(false)
    expect(swap({ ...take, spentReason: 'GATE_R29' })).toBe(false)
    expect(swap({ ...take, spentTry: 2 })).toBe(false)
    expect(swap({ ...take, tryNo: 3 })).toBe(false)
    expect(swap({ ...take, tryNo: 5 })).toBe(false)
    expect(swap({ ...take, reason: 'OWNER' })).toBe(false)
    expect(row(spent.id)).toEqual(spent)
    expect(journalTakeHolds(temp.db, take)).toBe(true)
  })

  it('takes it at its moment: the new id, the reason that holds now, the refusal cleared, its number kept — and never twice', async () => {
    const spent = await refusedOnce()
    const take = { ...takeAfter(spent), reason: 'GATE_R9' as const }
    expect(swap(take)).toBe(true)
    expect(row(spent.id)).toMatchObject({ cancel_id: 'zzzzzzz1', cancel_reason: 'GATE_R9', cancel_at: new Date(take.atMs).toISOString(), cancel_refusal: null, cancel_retcode: null, cancel_try: 2 })
    expect(swap(take, 'zzzzzzz2')).toBe(false) // the second tick over the same spent try: an open cancel now
    expect(journalTakeHolds(temp.db, { ...take, spentId: 'zzzzzzz1', spentReason: 'GATE_R9', spentTry: 2, tryNo: 3, afterMs: 30_000, atMs: take.atMs + 30_000 })).toBe(false) // open: never on silence
  })

  it('never past 0085’s ceiling: a fifth try is refused by the read, never thrown by the table after its file (the reviewer’s minor 1 on commit A)', async () => {
    const spent = await refusedOnce()
    temp.db.prepare('UPDATE executor_orders SET cancel_try = 4 WHERE id = ?').run(spent.id) // its last try, refused
    const last = row(spent.id)
    const take = { ...takeAfter(last), spentTry: 4, tryNo: 5, afterMs: 60_000, atMs: Date.parse(last.cancel_at ?? '') + 60_000 }
    expect(journalTakeHolds(temp.db, take)).toBe(false)
    expect(swap(take)).toBe(false)
    expect(row(spent.id)).toEqual(last)
  })

  it('never onto an order that ended', async () => {
    const spent = await refusedOnce()
    answer(spent.id, 2, { status: 'EXPIRED', order: '405048097' })
    tick()
    expect(swap(takeAfter(spent))).toBe(false)
  })
})

describe('J7 — his press on a refused journal try: the ledger’s half (mandatory red-proof)', () => {
  it('201: his OWNER cancel takes the row, its try cleared (0085 refuses his reason beside a try)', async () => {
    const spent = await refusedOnce()
    at(15_000)
    expect(swap(takeAfter(spent))).toBe(true)
    refuse(spent)
    tick()
    expect(row(spent.id)).toMatchObject({ cancel_try: 2, cancel_refusal: 'SEND_FAILED' })
    expect(await press(spent.id)).toBe(201)
    expect(row(spent.id)).toMatchObject({ cancel_reason: 'OWNER', cancel_try: null, cancel_refusal: null, cancel_at: now.toISOString() })
    expect(reported).toEqual([])
  })

  it('the swap never takes his cancel, whatever reason is bound', async () => {
    const order = await placed()
    expect(await press(order.id)).toBe(201)
    refuse(order)
    tick()
    const his = row(order.id)
    expect(his).toMatchObject({ cancel_reason: 'OWNER', cancel_refusal: 'SEND_FAILED' })
    const take = { ...takeAfter(his), spentReason: 'OWNER' as const, atMs: NOW.getTime() + 60_000 }
    expect(journalTakeHolds(temp.db, take)).toBe(false)
    expect(swap(take)).toBe(false)
    expect(row(order.id)).toEqual(his)
  })
})
