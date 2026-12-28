import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import { formatHeartbeat } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DayOrder, OrdersRead } from '../../shared/schemas/day-order.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { accountRoutes } from '../http/account-routes.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount, getAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getExecutorOrder, insertExecutorOrder, listAllExecutorOrders } from '../repository/executor-orders.ts'
import { settleFound, settleNotPlaced } from '../repository/executor-settles.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { setScenario } from '../repository/scenario-groups.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A send MetaTrader answered unclearly counts as possibly live — wherever its order could be lost or doubled**
 * (EXEC-SENT-1, D-1103; the plan's §2.6: M2, and the account's delete; data-integrity-reviewer's minor 2 on 0086):
 *
 * - **an either/or alternative** is not sent while a doubt stands, at any age, nor while one settled not placed has not been
 *   freed by a read after its decision (Z18);
 * - **the account's delete** is refused while a doubt is inside its order's window;
 * - **a restore** that would forget such a row is refused, as for a SENT or PLACED one.
 *
 * Red-proofs, this file alone: `factsOf`' `live` without the doubts (the plan's §7.3, 15), without the unfreed rows, with
 * them never freed; the delete without `countUnclearInLife`, and of any account; the restore without `listUnclearInLife`;
 * the window taken off; a settled doubt, or a definite refusal, still counted; `markFreeAfter` without its login.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock (UTC+3)
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const HAND: DayOrder = {
  ticket: 'ORDER:405770001', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'PLACED', setup_unix: NOON, done_unix: null, position_id: null,
  volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: null, target_scaled: null, magic: 0, comment: '',
}

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let judged: JudgedDay | null
let accountId: string
let card: Card
let sibling: Card

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-doubt-life-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write('h4mr4h-t0ken-0123456789')
  card = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER)
  sibling = createCard(temp.db, makeCard(accountId, { ...PLAN, entry_price_scaled: 415_100 }), BY_OWNER)
  setScenario(temp.db, card.id, sibling.id, { newId: () => testId('group'), at: INSTANT })
  read()
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

/** A fresh judging of now, its deals read asked `ageMs` ago. */
function read(orders: readonly DayOrder[] = [HAND], ageMs = 0, more: Partial<OrdersRead> = {}): void {
  const opening = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  judged = { accountId, facts: facts(), evaluation: evaluate(facts(), []), deals: [opening], dealsAtMs: now.getTime() - ageMs, ordersRead: { login: LOGIN, orders, refused: 0, connected: true, ...more }, atMs: now.getTime() }
  const beat = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(beat, formatHeartbeat({ login: LOGIN, mode: 'LIVE', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.02' }, '2026-10-12T12:00:00'))
  fs.utimesSync(beat, now, now)
}
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now, randomBytes: () => Uint8Array.from([1, 4, 2, 3, 4, 5, 6, 7]),
})
const executor = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const send = (planId: string) => executor().request(`/api/executor/plans/${planId}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
const s7 = async (planId: string): Promise<unknown> => {
  const answered = (await (await executor().request(`/api/executor/plans/${planId}/preflight`)).json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
  return answered.verdict.rows.find((one) => one.gate === 'S7')?.reason
}
const remove = () => new Hono().route('/api', accountRoutes({ db: temp.db, now: () => now, mediaRoot: temp.mediaRoot })).request(`/api/accounts/${accountId}`, { method: 'DELETE' })
const at = (ms: number): void => {
  now = new Date(NOW.getTime() + ms)
  read()
}

/** The row his 2026-11-24 left: sent at noon for an hour, answered SEND_FAILED 10031 a minute later. */
const doubt = (more: Partial<ExecutorOrder> = {}): ExecutorOrder => insertExecutorOrder(temp.db, {
  id: 'wrns80gb', account_id: accountId, plan_card_id: card.id, login: LOGIN, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_000,
  expires_broker: '2026-10-12T13:00:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
  doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: '2026-10-12T12:01:00', ended_cause: null,
  expires_at: '2026-10-12T10:00:00.000Z', replaces: null, last_ack_n: 1, created_at: NOW.toISOString(), updated_at: new Date(NOW.getTime() + 60_000).toISOString(), ...more,
})
const NOT_PLACED = { id: 'wrns80gb', n: 1, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE_REFUSALS } as const
const WINDOW = 65 * 60_000 // its own end, an hour on, and the five minutes for its answer

describe('an either/or alternative (Z18, R11)', () => {
  it('is refused while the doubt stands — past its order’s window too: an orphan on a DAY or GTC symbol outlives any', async () => {
    expect(await s7(sibling.id)).toEqual({ key: 'no-live' })
    doubt()
    at(120_000)
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    expect((await send(sibling.id)).status).toBe(409)
    expect(fs.readdirSync(folder).filter((name) => name.startsWith('req-'))).toEqual([])
    at(WINDOW + 3 * 3_600_000)
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    // Its own plan, as before — and the words' facts (D-1106): the read's own moment, no card holding its order.
    expect(await s7(card.id)).toEqual({ key: 'plan-unknown', order: 'wrns80gb', refusal: 'SEND_FAILED', retcode: 10_031, look: { read_at: now.toISOString(), held: null } })
  })

  it('a DUPLICATE_ID is one; a definite refusal is not', async () => {
    doubt({ refusal: 'DUPLICATE_ID', retcode: null })
    at(120_000)
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    temp.db.prepare("UPDATE executor_orders SET refusal = 'SEND_FAILED', retcode = 10027").run()
    expect(await s7(sibling.id)).toEqual({ key: 'no-live' })
  })

  it('settled not placed, it is refused until a read after the decision shows no trace of the order — on the read itself (B1)', async () => {
    const order = doubt()
    at(120_000)
    expect(settleNotPlaced(temp.db, { ...NOT_PLACED, at: now.toISOString() })).toBe(true)
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' }) // the read is of the decision's own instant
    at(125_000)
    read([HAND, { ...HAND, ticket: 'ORDER:405771851', magic: 26_102_201, comment: `H#${order.id}` }])
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    read([HAND], 0, { connected: false })
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    read([HAND], 0, { login: LOGIN + 1 })
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    judged = null
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    read()
    expect(await s7(sibling.id)).toEqual({ key: 'no-live' })
    expect((await send(sibling.id)).status).toBe(201)
  })

  it('found, it is its status: PLACED refuses, an end does not once a read has followed it (D-1273)', async () => {
    doubt()
    at(120_000)
    expect(settleFound(temp.db, { ...NOT_PLACED, by: 'JOURNAL', at: now.toISOString(), readAt: now.toISOString(), ticket: 'ORDER:405771851', status: 'PLACED', position: null, endedBroker: null })).toBe(true)
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    temp.db.prepare("UPDATE executor_orders SET status = 'EXPIRED', ended_broker = '2026-10-12T13:00:00'").run()
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-unread' }) // the read is of the end's own instant
    at(125_000)
    expect(await s7(sibling.id)).toEqual({ key: 'no-live' })
  })
})

describe('the account’s delete (rule 6)', () => {
  it('is refused while a doubt is inside its order’s window, named with the live ones; past it, or settled, it is not', async () => {
    doubt()
    at(120_000)
    const refused = await remove()
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: '1 order sent from a plan may still be live in MetaTrader — cancel or settle it first, or wait until it ends', live_orders: 1 })
    insertExecutorOrder(temp.db, { ...doubt({ id: 'umb3jene' }), id: 'plcd0001', status: 'PLACED', refusal: null, retcode: 10_009, order_ticket: 'ORDER:1', ended_broker: null })
    expect(await (await remove()).json()).toMatchObject({ live_orders: 3 })
    expect(getAccount(temp.db, accountId)).not.toBeNull()
    at(WINDOW - 1)
    expect((await remove()).status).toBe(409)
    at(WINDOW)
    expect((await remove()).status).toBe(200)
    expect(getAccount(temp.db, accountId)).toBeNull()
  })

  it('another account’s doubt does not hold it', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'other', mt5_account_number: LOGIN + 1 })).id
    doubt({ account_id: other, login: LOGIN + 1, plan_card_id: null })
    at(120_000)
    expect((await remove()).status).toBe(200)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ account_id: other, status: 'REFUSED' })
  })

  it('a doubt settled not placed does not hold it', async () => {
    doubt()
    at(120_000)
    settleNotPlaced(temp.db, { ...NOT_PLACED, at: now.toISOString() })
    expect((await remove()).status).toBe(200)
  })
})

describe('a restore (data-integrity-reviewer’s minor 2 on 0086 — the check read SENT and PLACED alone since 0044)', () => {
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, now, name)

  it('is refused, touching nothing, while a doubt inside its window is not in the file — and says MetaTrader’s answer was unclear', () => {
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, now).backup
    const order = doubt()
    at(120_000)
    expect(() => restore(name)).toThrow(/still live in MetaTrader and not in this backup \(wrns80gb\)\. MetaTrader answered wrns80gb unclearly, so it may be there\./)
    expect(listAllExecutorOrders(temp.db)).toEqual([order])
    at(WINDOW)
    expect(() => restore(name)).not.toThrow()
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toBeNull()
  })

  it('goes ahead when the file holds the row, when it was settled not placed, and when its refusal was a definite one', () => {
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, now).backup
    doubt({ retcode: 10_027 })
    at(120_000)
    expect(() => restore(name)).not.toThrow()
    doubt()
    const holding = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, new Date(now.getTime() + 1_000)).backup
    expect(() => restore(holding.name)).not.toThrow()
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'REFUSED' })
    settleNotPlaced(temp.db, { ...NOT_PLACED, at: now.toISOString() })
    expect(() => restore(name)).not.toThrow()
  })
})
