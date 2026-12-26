import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getExecutorOrder, listOrdersOfPlan } from '../repository/executor-orders.ts'
import { otherHalfOf } from '../repository/executor-parts.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { createExecFiles } from './exec-files.ts'
import { writeCancel } from './cancel.ts'
import { createExecutorPass } from './pass.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **What removes a two-target send** (PLAN-PARTS-2, D-1239; the plan's §P3 and §P4): one «لغو سفارش» cancels every live half; a
 * partial outcome is cancelled by nobody; a closed plan and a red day remove both, by their own code as it was.
 * The journal's side in a temp folder (rule 18); the EA is this file's `answer`.
 *
 * Red-proofs, this file alone: the press cancelling only the order it names; the half answered late left standing; his cancel
 * read from any reason.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const PLAN = {
  kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_873, target_price_scaled: 416_000, volume_lots_hundredths: 5,
  target2_price_scaled: 418_000, part1_lots_hundredths: 3, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30',
} as const

let temp: TempDb
let folder: string
let judged: JudgedDay
let accountId: string
let serial: number
let reported: unknown[]

const judgedOf = (guard: GuardFacts): JudgedDay => ({
  accountId, facts: guard, evaluation: evaluate(guard, []), dealsAtMs: NOW.getTime(), atMs: NOW.getTime(),
  deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })],
})
const deps = () => ({
  db: temp.db, files: createExecFiles({ folder, override: true }), token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => NOW,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial, 1, 2, 3, 4, 5, 6, 7]) }, quotes: NO_QUOTES, terminal: flatTerminal(LOGIN),
})
const app = () => new Hono().route('/api/executor', executorRoutes(deps()))
const tick = (): void => { createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) }).tick() }

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-cancel-parts-'))
  serial = 0
  reported = []
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write('h4mr4h-t0ken-0123456789')
  judged = judgedOf(facts())
  const beat = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(beat, formatHeartbeat({ login: LOGIN, mode: 'LIVE', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.02' }, '2026-10-12T12:00:00'))
  fs.utimesSync(beat, NOW, NOW)
})
afterEach(() => {
  expect(reported).toEqual([])
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const blank = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, id, at_broker: '2026-10-12T12:00:05', ...ack }))
}
const placed = (half: ExecutorOrder, order: string): void => {
  answer(half.id, 1, { status: 'PLACED', order, type: 'BUY_LIMIT', price: '4150.00', sl: '4148.73', tp: '4160.00', lots: '0.03' })
}
const row = (id: string): ExecutorOrder => getExecutorOrder(temp.db, id) ?? (() => { throw new Error(`no order ${id}`) })()
const cancels = () => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
  .map((name) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8'))).filter((one) => one !== null && one.op !== 'PLACE')
const press = async (id: string): Promise<number> => (await app().request(`/api/executor/orders/${id}/cancel`, { method: 'POST' })).status

/** A two-target plan sent by his press: half 1, half 2, neither answered. */
async function sent(): Promise<readonly [ExecutorOrder, ExecutorOrder]> {
  const plan = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER)
  const response = await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  expect(response.status).toBe(201)
  const [two, one] = listOrdersOfPlan(temp.db, plan.id)
  if (one?.part !== 1 || two?.part !== 2) throw new Error('not a pair')
  return [one, two]
}
async function live(): Promise<readonly [ExecutorOrder, ExecutorOrder]> {
  const [one, two] = await sent()
  placed(one, '405771851')
  placed(two, '405771852')
  tick()
  return [row(one.id), row(two.id)]
}

describe('«لغو سفارش» on a two-target send', () => {
  it.each([['half 1', 0], ['half 2', 1]] as const)('one press naming %s cancels both: a CANCEL each, as his', async (_name, named) => {
    const pair = await live()
    expect(await press(pair[named].id)).toBe(201)
    expect(cancels()).toEqual([expect.objectContaining({ op: 'CANCEL', target: pair[0].id, reason: 'OWNER' }), expect.objectContaining({ op: 'CANCEL', target: pair[1].id, reason: 'OWNER' })])
    expect(pair.map((half) => row(half.id).cancel_reason)).toEqual(['OWNER', 'OWNER'])
    expect(await press(pair[0].id), 'both cancels are open').toBe(409)
    expect(cancels()).toHaveLength(2)
  })

  it('a half refused is left alone, and nothing but his press ever cancels the live one', async () => {
    const [one, two] = await sent()
    placed(one, '405771851')
    answer(two.id, 1, { status: 'REFUSED', reason: 'MAX_PENDINGS' })
    tick()
    tick()
    expect([row(one.id).status, row(two.id).status, row(two.id).refusal]).toEqual(['PLACED', 'REFUSED', 'MAX_PENDINGS'])
    expect(cancels(), 'a partial outcome cancels nothing').toEqual([])
    expect(await press(two.id), 'whichever half the press names').toBe(201)
    expect(cancels()).toEqual([expect.objectContaining({ target: one.id, reason: 'OWNER' })])
  })

  it('a half filled: the other, still waiting, is cancelled', async () => {
    const [one, two] = await live()
    answer(one.id, 2, { status: 'FILLED', order: '405771851', position: '405771851' })
    tick()
    expect(await press(one.id)).toBe(201)
    expect(cancels()).toEqual([expect.objectContaining({ target: two.id })])
  })

  it('a half not answered yet is cancelled as his once it is placed — and not before', async () => {
    const [one, two] = await sent()
    placed(one, '405771851')
    tick()
    expect(await press(one.id)).toBe(201)
    tick()
    expect(cancels()).toEqual([expect.objectContaining({ target: one.id })])
    placed(two, '405771852')
    tick()
    expect(cancels()).toEqual([expect.objectContaining({ target: one.id }), expect.objectContaining({ target: two.id, reason: 'OWNER' })])
    tick()
    expect(cancels()).toHaveLength(2)
  })

  it('a half answered late after the day’s own cancel of the other takes none as his', async () => {
    const [one, two] = await sent()
    placed(one, '405771851')
    tick()
    writeCancel(deps(), LOGIN, [row(one.id)], 'GATE_R1', 'one', 'any-age')
    placed(two, '405771852')
    tick()
    expect([row(two.id).status, row(two.id).cancel_id]).toEqual(['PLACED', null])
  })

  it('names the other half from either, and none for an order that is no half', async () => {
    const [one, two] = await sent()
    expect([otherHalfOf(temp.db, one.id)?.id, otherHalfOf(temp.db, two.id)?.id, otherHalfOf(temp.db, 'nothing0')]).toEqual([two.id, one.id, null])
    const whole = createCard(temp.db, makeCard(accountId, { ...PLAN, direction: 'SHORT', stop_price_scaled: 415_127, target_price_scaled: 414_000, target2_price_scaled: null, part1_lots_hundredths: null }), BY_OWNER)
    const response = await app().request(`/api/executor/plans/${whole.id}/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(otherHalfOf(temp.db, ((await response.json()) as ExecutorOrder).id)).toBeNull()
  })
})

describe('what the journal removes by itself — its code as it was', () => {
  it('PLAN_CLOSED: a withdrawn plan’s halves, a CANCEL each', async () => {
    const [one, two] = await live()
    withdrawPlan(temp.db, one.plan_card_id ?? '', { id: randomUUID(), at: NOW.toISOString() }, BY_OWNER)
    tick()
    expect(cancels()).toHaveLength(2)
    expect(cancels()).toEqual(expect.arrayContaining([expect.objectContaining({ target: one.id, reason: 'PLAN_CLOSED' }), expect.objectContaining({ target: two.id, reason: 'PLAN_CLOSED' })]))
  })

  it('a half placed after its plan closed goes for that reason, never as his', async () => {
    const [one, two] = await sent()
    placed(one, '405771851')
    tick()
    withdrawPlan(temp.db, one.plan_card_id ?? '', { id: randomUUID(), at: NOW.toISOString() }, BY_OWNER)
    tick()
    placed(two, '405771852')
    tick()
    expect([row(one.id).cancel_reason, row(two.id).cancel_reason]).toEqual(['PLAN_CLOSED', 'PLAN_CLOSED'])
  })

  it('CANCEL_ALL: a red day removes both with one file', async () => {
    const pair = await live()
    judged = judgedOf(facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }))
    tick()
    expect(cancels()).toEqual([expect.objectContaining({ op: 'CANCEL_ALL', reason: 'GATE_R1' })])
    const [first, second] = pair.map((half) => row(half.id))
    expect([first?.cancel_reason, second?.cancel_reason, first?.cancel_id === second?.cancel_id]).toEqual(['GATE_R1', 'GATE_R1', true])
  })
})
