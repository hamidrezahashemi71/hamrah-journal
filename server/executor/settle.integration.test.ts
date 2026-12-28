import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { SETTLE_ABSENT_AFTER_MS } from '../../shared/executor/settle.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DayOrder, OrdersRead } from '../../shared/schemas/day-order.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { restoreBackup } from '../backup/restore.ts'
import { takeBackup } from '../backup/export.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import { endsKeyOf } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { getExecutorOrder, insertExecutorOrder, listExecutorPositions, listOrdersOfPlan } from '../repository/executor-orders.ts'
import { listAllSettlements, settleNotPlaced } from '../repository/executor-settles.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { setScenario } from '../repository/scenario-groups.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { createDueReads, type DueReads } from './due-reads.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { executorJudgings, type ExecutorJudgings } from './mount.ts'
import { createExecutorPass, type ExecutorPass } from './pass.ts'
import type { CancelNoticeDoor } from './refused-notice.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **The journal settles a send MetaTrader answered unclearly, by itself** (EXEC-SENT-1, D-1104; the plan's §7.2, Z1–Z20 and
 * its races R1–R13) — the pass, the routes and the gates over a temp journal; the EA is played by this file in a temp folder,
 * never his MetaTrader folder (rule 18); the door is a recording stand-in. `read` hands a judging on exactly as the guard
 * does (`executorJudgings`, the read's moment and the ends it followed); the guard itself, its cache and the reads it makes
 * are `settle-reads.integration.test.ts`'s. Broker UTC+3; the send at noon, MetaTrader's unclear answer a minute later.
 *
 * Red-proofed against this file alone, beside the cases that name theirs: every clause of the verdict table (V1 and the
 * strict «after the decision» only in `settle.test.ts` — here `answering` has already set such a read aside); the step
 * before the answers (R1) and after the cancels (R12); a stale judging judged; the chart not following a find, an end, an
 * overturn; FILLED at its last deal; `read_at` the decision's own moment; DUPLICATE_ID no doubt; a row that throws stopping
 * the rest; a failure reported every tick; a sibling doubt the read holds not said, or any said (m2); the request read
 * outside its own try (m3); the decisions not counted among the ends, or counted once (m1).
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const MAGIC = 26_102_201
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const DOUBT_MS = 60_000 // the EA's unclear answer, after the send
const TICKET = 405_771_851
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
/** The read's newest opening, two days back: what the plan's exit cost is reserved from — long before any belt. */
const OPENED = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let accountId: string
let due: DueReads
let judgings: ExecutorJudgings
let pass: ExecutorPass
let guard: GuardFacts
let kept: { readonly deals: readonly Deal[]; readonly atMs: number; readonly ends: string; readonly orders: OrdersRead | null }
let reported: unknown[]
let said: Parameters<CancelNoticeDoor['say']>[0][]
let failing: boolean

const door: CancelNoticeDoor = {
  say: (request) => {
    if (failing) throw new Error('the window could not be started')
    said.push(request)
  },
  language: () => 'fa',
}
let serial = 0
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: (id) => judgings.judgedOf(id), now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial % 256, Math.floor(serial / 256), 9, 3, 4, 5, 6, 7]) }, notice: door, due,
})

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-settle-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  guard = facts()
  reported = []
  said = []
  failing = false
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  due = createDueReads()
  judgings = executorJudgings(temp.db, due)
  pass = createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) })
  beat()
  read([])
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const beat = (): void => {
  const file = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(file, formatHeartbeat({ login: LOGIN, mode: 'LIVE', enabled: true, trade_allowed: true, magic: MAGIC, version: '1.02' }, '2026-10-12T12:00:00'))
  const when = new Date(now.getTime() - 2_000)
  fs.utimesSync(file, when, when)
}
/** A judging of this moment on the deals read as it was kept — the guard's quiet tick. */
const judge = (): void => {
  judgings.onJudged({ accountId, facts: guard, evaluation: evaluate(guard, []), deals: kept.deals, dealsAtMs: kept.atMs, dealsEnds: kept.ends, ordersRead: kept.orders, atMs: now.getTime() })
}
/** A deals read of this moment, as `deals-cache.ts` stamps it: never at or before an end it followed. */
function read(orders: readonly DayOrder[], more: { readonly deals?: readonly Deal[] } & Partial<OrdersRead> = {}): void {
  const { deals = [], ...wholeness } = more
  const mark = judgings.endsOf(accountId)
  kept = { deals: [OPENED, ...deals], atMs: Math.max(now.getTime(), (mark.latestMs ?? -Infinity) + 1), ends: endsKeyOf(mark), orders: { login: LOGIN, orders, refused: 0, connected: true, ...wholeness } }
  judge()
}
const at = (ms: number): void => {
  now = new Date(NOW.getTime() + ms)
  beat()
  judge()
}
/** That long after the moment it is. */
const later = (ms: number): void => { at(now.getTime() - NOW.getTime() + ms) }
const tick = (): void => { pass.tick() }
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const request = (id: string) => parseRequest(fs.readFileSync(path.join(folder, `req-${String(LOGIN)}-${id}.txt`), 'utf8'))
const cancels = () => requests().map((name) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8'))).filter((one) => one !== null && one.op !== 'PLACE')
const blank = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, id, at_broker: '2026-10-12T12:01:00', ...ack }))
}
const row = (id: string): ExecutorOrder => {
  const found = getExecutorOrder(temp.db, id)
  if (found === null) throw new Error(`no order ${id}`)
  return found
}
const decisions = (id: string) => listAllSettlements(temp.db).filter((one) => one.order_id === id)
const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const send = (planId: string) => app().request(`/api/executor/plans/${planId}/send`, json({}))
const cancelPress = async (id: string): Promise<number> => (await app().request(`/api/executor/orders/${id}/cancel`, { method: 'POST' })).status
const s7 = async (planId: string | null): Promise<unknown> => {
  const answered = (await (await app().request(`/api/executor/plans/${planId ?? ''}/preflight`)).json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
  return answered.verdict.rows.find((one) => one.gate === 'S7')?.reason
}
/** S7 of a doubt nobody has settled: which order, what MetaTrader answered, and the journal's look for it so far (D-1106). */
const unknown = (order: ExecutorOrder, readAt: string | null, held: { order: string; card: string } | null = null) =>
  ({ key: 'plan-unknown', order: order.id, refusal: 'SEND_FAILED', retcode: 10_031, look: { read_at: readAt, held } })
const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)

/** An order as MetaTrader's read holds it, with the EA's mark of that request. */
const marked = (id: string, more: Partial<DayOrder> = {}): DayOrder => ({
  ticket: `ORDER:${String(TICKET)}`, symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'PLACED', setup_unix: NOON + 2, done_unix: null,
  position_id: null, volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: 417_000, magic: MAGIC, comment: `H#${id}`, ...more,
})
const HAND: DayOrder = marked('handhand', { ticket: 'ORDER:405770001', magic: 0, comment: '' })
const FILL = deal({ entry: 'IN', order: TICKET, position_id: TICKET, volume_lots_hundredths: 5, broker_time_unix: NOON + 127 })
const FILLED = { state: 'FILLED', position_id: TICKET, done_unix: NOON + 127 } as const

async function sent(more: Partial<Card> = {}): Promise<ExecutorOrder> {
  const card = plan(more)
  const response = await send(card.id)
  if (response.status !== 201) throw new Error(`the send was refused (${String(response.status)}): ${await response.text()}`)
  return (await response.json()) as ExecutorOrder
}
/** His 2026-11-24: sent, and a minute later answered SEND_FAILED 10031 — it cannot rule out a placed order. */
async function doubted(more: Partial<Card> = {}, ack: Partial<Ack> = { reason: 'SEND_FAILED', code: 10_031 }): Promise<ExecutorOrder> {
  const order = await sent(more)
  later(DOUBT_MS)
  answer(order.id, 1, { status: 'REFUSED', ...ack })
  tick()
  return row(order.id)
}
/** A doubt, then a read two seconds on that holds its order waiting: found PLACED at the next tick. */
async function adopted(more: Partial<Card> = {}): Promise<ExecutorOrder> {
  const order = await doubted(more)
  later(2_000)
  read([HAND, marked(order.id)])
  later(3_000)
  tick()
  return row(order.id)
}
/** A doubt, then a whole connected read a minute on that does not hold it: settled not placed by the journal. */
async function notPlaced(more: Partial<Card> = {}): Promise<ExecutorOrder> {
  const order = await doubted(more)
  later(SETTLE_ABSENT_AFTER_MS)
  read([HAND])
  tick()
  return row(order.id)
}
const AFTER = DOUBT_MS + SETTLE_ABSENT_AFTER_MS

describe('Z1 — found waiting in MetaTrader: PLACED, and an order like any other from then on', () => {
  it('the row becomes what MetaTrader shows; S7, the chart and the decision follow; nothing is written to the exec folder', async () => {
    const order = await doubted()
    expect(order).toMatchObject({ status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, ended_broker: '2026-10-12T12:01:00', doubt: null })
    expect(await s7(order.plan_card_id)).toEqual(unknown(order, null)) // no read since the doubt
    const before = requests()
    at(DOUBT_MS + 2_000)
    read([HAND, marked(order.id)])
    const readAt = now.toISOString()
    expect(row(order.id)).toEqual(order) // the guard's read alone settles nothing: the pass does
    at(DOUBT_MS + 5_000)
    tick()
    expect(row(order.id)).toMatchObject({
      status: 'PLACED', refusal: null, retcode: 10_031, order_ticket: `ORDER:${String(TICKET)}`, position_ticket: null, ended_broker: null, doubt: 'SEND_FAILED',
      settled_by: 'JOURNAL', settled_at: now.toISOString(), updated_at: now.toISOString(), last_ack_n: 1,
    })
    expect(decisions(order.id)).toEqual([{
      order_id: order.id, seq: 1, decided_by: 'JOURNAL', verdict: 'PLACED', order_ticket: `ORDER:${String(TICKET)}`, position_ticket: null, ended_broker: null,
      decided_at: now.toISOString(), read_at: readAt, prior_status: 'REFUSED', prior_refusal: 'SEND_FAILED', prior_retcode: 10_031, prior_ended_broker: '2026-10-12T12:01:00',
    }])
    expect(await s7(order.plan_card_id)).toMatchObject({ key: 'plan-live' })
    expect(getCard(temp.db, order.plan_card_id ?? '')?.show_on_chart).toBe(1)
    expect(requests()).toEqual(before)
    tick()
    expect(decisions(order.id)).toHaveLength(1) // a second tick over the same read decides nothing again
    expect(said).toEqual([])
    expect(reported).toEqual([])
  })

  it('R8: his «لغو سفارش» removes it by its id; the EA’s REMOVED applies as answer 2, and the doubt’s code stays in its decision (Z17)', async () => {
    const order = await adopted()
    expect(await cancelPress(order.id)).toBe(201)
    expect(cancels()).toMatchObject([{ op: 'CANCEL', target: order.id, reason: 'OWNER' }])
    answer(order.id, 2, { status: 'REMOVED', order: String(TICKET), code: 10_009, at_broker: '2026-10-12T12:02:00' })
    at(DOUBT_MS + 10_000)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', retcode: 10_009, ended_broker: '2026-10-12T12:02:00', doubt: 'SEND_FAILED', last_ack_n: 2 })
    expect(decisions(order.id)).toMatchObject([{ verdict: 'PLACED', prior_retcode: 10_031 }])
    expect(getCard(temp.db, order.plan_card_id ?? '')?.show_on_chart).toBe(0)
  })

  it('R12: the plan he closed while it was a doubt — nothing is written for it; found, the same tick cancels it', async () => {
    const order = await doubted()
    temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run(now.toISOString(), order.plan_card_id)
    tick()
    expect(cancels()).toEqual([])
    at(DOUBT_MS + 2_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', cancel_reason: 'PLAN_CLOSED', cancel_at: now.toISOString() })
    expect(cancels()).toMatchObject([{ op: 'CANCEL', target: order.id, reason: 'PLAN_CLOSED' }])
  })

  it('a red day gate removes it with the rest (E-6): the risk budget and the day’s stop see it again', async () => {
    const order = await adopted()
    guard = facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] })
    at(DOUBT_MS + 10_000)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', cancel_reason: 'GATE_R29' })
    expect(cancels()).toMatchObject([{ op: 'CANCEL_ALL', reason: 'GATE_R29' }])
  })

  it('a journal cancel of it refused 10031 is tried again, as any order’s', async () => {
    const order = await adopted()
    temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run(now.toISOString(), order.plan_card_id)
    tick()
    const first = row(order.id).cancel_id ?? ''
    answer(first, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', cancel_refusal: 'SEND_FAILED' })
    at(DOUBT_MS + 5_000 + 15_000)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', cancel_try: 2, cancel_refusal: null })
    expect(cancels()).toHaveLength(2)
  })

  it('DUPLICATE_ID is a doubt too: the EA stopped before answering, and its order is found', async () => {
    const order = await doubted({}, { reason: 'DUPLICATE_ID', code: null })
    at(DOUBT_MS + 2_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', doubt: 'DUPLICATE_ID', order_ticket: `ORDER:${String(TICKET)}` })
  })
})

describe('Z2, Z3, Z4 — found at its end', () => {
  it('Z2: FILLED at its first deal, its position named — S7 «plan-filled», and «از پلن» reads it', async () => {
    const order = await doubted()
    at(DOUBT_MS + 2_000)
    const later = deal({ entry: 'IN', order: TICKET, position_id: TICKET, volume_lots_hundredths: 2, broker_time_unix: NOON + 140 })
    read([marked(order.id, FILLED)], { deals: [later, FILL] })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'FILLED', order_ticket: `ORDER:${String(TICKET)}`, position_ticket: `POSITION:${String(TICKET)}`, ended_broker: '2026-10-12T12:02:07', settled_by: 'JOURNAL' })
    expect(decisions(order.id)).toMatchObject([{ verdict: 'FILLED', position_ticket: `POSITION:${String(TICKET)}`, ended_broker: '2026-10-12T12:02:07' }])
    expect(await s7(order.plan_card_id)).toEqual({ key: 'plan-filled' })
    expect(listExecutorPositions(temp.db, accountId)).toEqual(new Set([`POSITION:${String(TICKET)}`]))
  })

  it('Z14b: an active, part-filled order is FILLED at its first deal’s moment, its decision kept (N1)', async () => {
    const order = await doubted()
    at(DOUBT_MS + 2_000)
    const part = deal({ entry: 'IN', order: TICKET, position_id: TICKET, volume_lots_hundredths: 2, broker_time_unix: NOON + 90 })
    read([marked(order.id, { state: 'PARTIAL', position_id: TICKET })], { deals: [part] })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'FILLED', ended_broker: '2026-10-12T12:01:30' })
    expect(decisions(order.id)).toMatchObject([{ verdict: 'FILLED', ended_broker: '2026-10-12T12:01:30' }])
    expect(reported).toEqual([])
  })

  it.each([
    ['Z3', 'EXPIRED', 'EXPIRED'], ['Z4', 'CANCELED', 'REMOVED'], ['Z4', 'REJECTED', 'REMOVED'],
  ] as const)('%s: %s in MetaTrader → %s; sent again only on a read made after it', async (_z, state, status) => {
    const order = await doubted()
    const planId = order.plan_card_id
    at(DOUBT_MS + 2_000)
    read([marked(order.id, { state, done_unix: NOON + 100 })])
    tick()
    expect(row(order.id)).toMatchObject({ status, order_ticket: `ORDER:${String(TICKET)}`, ended_broker: '2026-10-12T12:01:40', refusal: null })
    expect(await s7(planId)).toEqual({ key: 'no-facts' })
    expect((await send(planId ?? '')).status).toBe(409)
    at(DOUBT_MS + 7_000)
    read([marked(order.id, { state, done_unix: NOON + 100 })])
    expect(await s7(planId)).toEqual({ key: 'resend', last: status })
    expect(getCard(temp.db, planId ?? '')?.show_on_chart).toBe(0)
  })

  it('Z15: a CANCEL_ALL removed the orphan by chance — its answer goes unread, and the next read finds it REMOVED', async () => {
    const order = await doubted()
    answer(order.id, 2, { status: 'REMOVED', order: String(TICKET), code: 10_009 })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REFUSED', last_ack_n: 1 })
    at(DOUBT_MS + 2_000)
    read([marked(order.id, { state: 'CANCELED', done_unix: NOON + 65 })])
    tick()
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', ended_broker: '2026-10-12T12:01:05', last_ack_n: 1 })
    expect(decisions(order.id)).toHaveLength(1)
  })
})

describe('Z5, Z6 — «not placed» by itself: a minute on, on a whole read taken while connected, with no fill of its numbers', () => {
  it('Z5: settled at +60 s, its EA’s words kept; S7 waits for a read after the decision — and then the plan is sent again', async () => {
    const order = await doubted()
    const planId = order.plan_card_id ?? ''
    at(DOUBT_MS + SETTLE_ABSENT_AFTER_MS)
    read([HAND])
    const readAt = now.toISOString()
    at(DOUBT_MS + SETTLE_ABSENT_AFTER_MS + 5_000)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, order_ticket: null, doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: now.toISOString() })
    expect(decisions(order.id)).toMatchObject([{ verdict: 'NOT_PLACED', decided_by: 'JOURNAL', read_at: readAt, order_ticket: null }])
    expect(getCard(temp.db, planId)?.show_on_chart).toBe(0)
    expect(await s7(planId)).toEqual({ key: 'settle-read' }) // the very read it was judged on came before the decision
    expect((await send(planId)).status).toBe(409)
    expect(requests()).toHaveLength(1)
    at(DOUBT_MS + SETTLE_ABSENT_AFTER_MS + 7_000)
    read([HAND])
    expect(await s7(planId)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
    expect((await send(planId)).status).toBe(201)
    expect(requests()).toHaveLength(2)
    expect(said).toEqual([])
    expect(reported).toEqual([])
  })

  // Red-proofs: V9 without its 60 s; without `connected`; on a refused order; without the belt; with no request — each red here.
  it.each([
    ['a second too soon', -1, {}], ['not connected', 0, { connected: false }], ['an order the connector refused', 0, { refused: 1 }],
    ['a connector that does not say', 0, { connected: null }],
    ['a fill of its numbers', 0, { deals: [deal({ entry: 'IN', broker_time_unix: NOON + 30 })] }],
    ['a part of its lots filled', 0, { deals: [deal({ entry: 'IN', volume_lots_hundredths: 2, broker_time_unix: NOON - 5 })] }],
  ] as const)('Z6: %s — nothing is decided', async (_why, shift, more) => {
    const order = await doubted()
    at(DOUBT_MS + SETTLE_ABSENT_AFTER_MS + shift)
    read([HAND], more)
    tick()
    expect(row(order.id)).toEqual(order)
    expect(decisions(order.id)).toEqual([])
    expect(await s7(order.plan_card_id)).toEqual(unknown(order, new Date(kept.atMs).toISOString()))
    expect((await send(order.plan_card_id ?? '')).status).toBe(409)
  })

  it('Z6: its request file gone, or not its own — the belt’s numbers are unknown, so nothing is decided', async () => {
    const order = await doubted()
    const file = path.join(folder, `req-${String(LOGIN)}-${order.id}.txt`)
    const text = fs.readFileSync(file, 'utf8')
    fs.rmSync(file)
    at(AFTER)
    read([HAND])
    tick()
    expect(row(order.id)).toEqual(order)
    fs.writeFileSync(file, text.replace(`id=${order.id}`, 'id=zzzzzzz9'))
    tick()
    expect(row(order.id)).toEqual(order)
    fs.writeFileSync(file, text)
    tick()
    expect(row(order.id).settled_by).toBe('JOURNAL')
  })

  it('a judging older than three ticks decides nothing, and neither does one whose deals read failed', async () => {
    const order = await doubted()
    at(AFTER)
    read([HAND])
    now = new Date(now.getTime() + 60_000) // the guard stopped: no judging of this moment
    tick()
    expect(row(order.id)).toEqual(order)
    judgings.onJudged({ accountId, facts: guard, evaluation: evaluate(guard, []), deals: [], dealsAtMs: null, dealsEnds: null, ordersRead: null, atMs: now.getTime() })
    tick()
    expect(row(order.id)).toEqual(order)
  })
})

describe('Z7, Z8, Z16 — a mark that cannot be taken, or no mark to read', () => {
  it('Z7: two orders with its comment, or its comment under another magic — nothing is decided, at any age', async () => {
    const order = await doubted()
    at(AFTER)
    read([marked(order.id), marked(order.id, { ticket: 'ORDER:405771852' })])
    tick()
    read([marked(order.id, { magic: 777 })])
    tick()
    read([marked(order.id, { magic: null })])
    tick()
    expect(row(order.id)).toEqual(order)
    expect(await s7(order.plan_card_id)).toEqual(unknown(order, new Date(kept.atMs).toISOString()))
  })

  it('with no heartbeat the comment alone is the mark', async () => {
    const order = await doubted()
    at(DOUBT_MS + 2_000)
    fs.rmSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`))
    read([marked(order.id, { magic: 777 })])
    tick()
    expect(row(order.id).status).toBe('PLACED')
  })

  it('Z8: orders that carry no mark (an older connector, the simulator), or none handed on — nothing is decided', async () => {
    const order = await doubted()
    at(AFTER)
    const bare = Object.fromEntries(Object.entries(marked(order.id)).filter(([key]) => key !== 'magic' && key !== 'comment')) as DayOrder
    read([bare])
    tick()
    kept = { ...kept, orders: null }
    judge()
    tick()
    expect(row(order.id)).toEqual(order)
  })

  it('Z16, R13: the order is another live card’s own ticket — nothing, until that card is settled; its own plan’s card never holds it back', async () => {
    const order = await doubted()
    const hand = plan({ mt5_ticket: `ORDER:${String(TICKET)}`, plan_source: 'PENDING_ORDER' })
    at(DOUBT_MS + 2_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id)).toEqual(order)
    // Said, on the page (D-1106, string 13): which order, and whose card — and the read's own moment, whatever its judging's age.
    expect(await s7(order.plan_card_id)).toEqual(unknown(order, new Date(kept.atMs).toISOString(), { order: String(TICKET), card: hand.ref ?? 'no ref' }))
    now = new Date(now.getTime() + 60_000)
    expect(await s7(order.plan_card_id)).toEqual(unknown(order, new Date(kept.atMs).toISOString(), { order: String(TICKET), card: hand.ref ?? 'no ref' }))
    at(DOUBT_MS + 2_000)
    deleteCard(temp.db, hand.id, now.toISOString())
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', order_ticket: `ORDER:${String(TICKET)}` })

    // The plan's own order, linked to it by a sync while its answer was in doubt: linked after the send, for a ticketed plan is not sent (D-1274).
    const own = await doubted()
    temp.db.prepare('UPDATE cards SET mt5_ticket = ?, plan_source = ? WHERE id = ?').run('ORDER:405771899', 'PENDING_ORDER', own.plan_card_id)
    later(4_000)
    read([marked(own.id, { ticket: 'ORDER:405771899' })])
    tick()
    expect(row(own.id)).toMatchObject({ status: 'PLACED', order_ticket: 'ORDER:405771899' })
  })

  it('a ticket another row of the account and login holds is never taken twice', async () => {
    const first = await adopted()
    const second = await doubted()
    later(20_000)
    read([marked(first.id), marked(second.id)]) // two marks, one ticket: a broker that renumbered would look like this
    tick()
    expect(row(second.id)).toMatchObject({ status: 'REFUSED', doubt: null })
  })
})

describe('a read of another login settles nothing and frees nothing', () => {
  // Red-proof: the login clause taken out of `settleVerdictOf`, of `followedEndOf`, of `markFreeAfter` — each its line red.
  it('neither «found», nor «not placed», nor an end, nor the plan of one settled not placed', async () => {
    const order = await doubted()
    at(AFTER)
    read([marked(order.id)], { login: LOGIN + 1 })
    tick()
    read([HAND], { login: LOGIN + 1 })
    tick()
    expect(row(order.id)).toEqual(order)
    expect(await s7(order.plan_card_id)).toEqual(unknown(order, null)) // and the page names no read of it
    read([HAND])
    tick()
    expect(row(order.id).settled_by).toBe('JOURNAL')
    at(AFTER + 5_000)
    read([HAND], { login: LOGIN + 1 })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    const other = await adopted()
    later(10_000)
    read([marked(other.id, { state: 'EXPIRED', done_unix: NOON + 200 })], { login: LOGIN + 1 })
    tick()
    expect(row(other.id).status).toBe('PLACED')
  })
})

describe('Z10 — an adopted order followed to its end by its ticket', () => {
  it('still waiting, or not in the read at all: nothing — an absence ends nothing', async () => {
    const order = await adopted()
    at(DOUBT_MS + 30_000)
    read([marked(order.id)])
    tick()
    read([HAND])
    tick()
    expect(row(order.id)).toEqual(order)
  })

  it('EXPIRED, and REMOVED by hand in MetaTrader — at MetaTrader’s own moment, its decision after the find', async () => {
    const order = await adopted()
    at(DOUBT_MS + 30_000)
    read([marked(order.id, { state: 'EXPIRED', done_unix: NOON + 80 })])
    tick()
    expect(row(order.id)).toMatchObject({ status: 'EXPIRED', ended_broker: '2026-10-12T12:01:20', settled_by: 'JOURNAL', settled_at: now.toISOString() })
    expect(decisions(order.id)).toMatchObject([{ seq: 1, verdict: 'PLACED' }, { seq: 2, verdict: 'EXPIRED', prior_status: 'PLACED' }])
    expect(getCard(temp.db, order.plan_card_id ?? '')?.show_on_chart).toBe(0)

    const second = await doubted({ entry_price_scaled: 415_100 })
    later(2_000)
    read([marked(second.id, { ticket: 'ORDER:405771852' })])
    tick()
    later(10_000)
    read([marked(second.id, { ticket: 'ORDER:405771852', state: 'CANCELED', done_unix: NOON + 95 })])
    tick()
    expect(row(second.id)).toMatchObject({ status: 'REMOVED', ended_broker: '2026-10-12T12:01:35' })
  })

  it('FILLED — by its position, or by a deal naming it while the order’s row still says it waits', async () => {
    const order = await adopted()
    at(DOUBT_MS + 70_000)
    read([marked(order.id)], { deals: [FILL] })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'FILLED', position_ticket: `POSITION:${String(TICKET)}`, ended_broker: '2026-10-12T12:02:07' })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'plan-filled' })
  })

  it('a read made before the row last moved ends nothing (V1)', async () => {
    const order = await doubted()
    at(DOUBT_MS + 2_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id).status).toBe('PLACED')
    kept = { ...kept, ends: endsKeyOf(judgings.endsOf(accountId)), orders: { login: LOGIN, orders: [marked(order.id, { state: 'EXPIRED', done_unix: NOON + 61 })], refused: 0, connected: true } }
    judge() // a read of the decision's own instant
    tick()
    expect(row(order.id).status).toBe('PLACED')
  })

  it('R1: the EA’s answer is read first in the tick and wins — the follow then changes nothing', async () => {
    const order = await adopted()
    expect(await cancelPress(order.id)).toBe(201)
    at(DOUBT_MS + 30_000)
    read([marked(order.id, { state: 'EXPIRED', done_unix: NOON + 80 })])
    answer(order.id, 2, { status: 'REMOVED', order: String(TICKET), at_broker: '2026-10-12T12:01:19' })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', ended_broker: '2026-10-12T12:01:19', last_ack_n: 2 })
    expect(decisions(order.id)).toHaveLength(1)
  })

  // Red-proof: `doubt IS NOT NULL` taken out of `listSettleRows` and of `followEnd` together — red here; either alone holds
  // it (then 0086's CHECK does), and each is pinned by `executor-settles.integration.test.ts`.
  it('an order with no doubt behind it is never followed: the EA answers for it', async () => {
    const order = await sent()
    answer(order.id, 1, { status: 'PLACED', order: String(TICKET), type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    tick()
    at(30_000)
    read([marked(order.id, { state: 'EXPIRED', done_unix: NOON + 20 })])
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', doubt: null })
    expect(decisions(order.id)).toEqual([])
    expect(reported).toEqual([]) // not even tried: 0086's CHECK would refuse a settlement with no doubt behind it
  })
})

describe('Z13 — a cancel of an adopted order already gone: the EA answers only the cancel’s own id', () => {
  it('a read is asked 15 s after that cancel, and it ends the row', async () => {
    const order = await adopted()
    const asked = due.of(accountId)
    expect(await cancelPress(order.id)).toBe(201)
    const cancelled = now.getTime() - NOW.getTime()
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REMOVED' })
    at(cancelled + 14_999)
    tick()
    expect(due.of(accountId)).toBe(asked)
    at(cancelled + 15_000)
    tick()
    expect(due.of(accountId)).toBe(asked + 1)
    read([marked(order.id, { state: 'CANCELED', done_unix: NOON + 64 })])
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', ended_broker: '2026-10-12T12:01:04' })
  })
})

describe('Z11, Z12 — an order recorded as not placed turns up after all', () => {
  // Red-proofs: the window for an ended order, none for a fill, 8b's two halves; and drawn whatever the swap answered — the
  // case of a ticket another row holds, the last of this block.
  it('Z11: found by the journal, both decisions kept, the chart on — and one desktop window, once', async () => {
    const order = await notPlaced()
    expect(row(order.id)).toMatchObject({ status: 'REFUSED', settled_by: 'JOURNAL' })
    at(AFTER + 30_000)
    read([HAND, marked(order.id)])
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', refusal: null, doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: now.toISOString() })
    expect(decisions(order.id)).toMatchObject([{ seq: 1, verdict: 'NOT_PLACED', decided_by: 'JOURNAL' }, { seq: 2, verdict: 'PLACED', decided_by: 'JOURNAL', prior_status: 'REFUSED' }])
    expect(getCard(temp.db, order.plan_card_id ?? '')?.show_on_chart).toBe(1)
    const ref = getCard(temp.db, order.plan_card_id ?? '')?.ref ?? 'no ref'
    expect(said).toEqual([{ lines: [`سفارش ${String(TICKET)} از پلن ${ref} در متاتریدر هست، با اینکه «گذاشته نشد» ثبت شده بود.`], quiet: '12:00 بروکر', mark: 'danger', stay: 'until-closed' }])
    tick()
    at(AFTER + 35_000)
    tick()
    expect(said).toHaveLength(1)
    expect(decisions(order.id)).toHaveLength(2)
  })

  it('Z11: his «در متاتریدر نیست» is turned over the same way, kept beside the journal’s', async () => {
    const order = await doubted()
    at(DOUBT_MS + 5_000)
    settleNotPlaced(temp.db, { id: order.id, n: 1, at: now.toISOString(), readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE_REFUSALS })
    read([marked(order.id)])
    at(DOUBT_MS + 10_000)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', settled_by: 'JOURNAL' })
    expect(decisions(order.id)).toMatchObject([{ decided_by: 'OWNER', verdict: 'NOT_PLACED' }, { decided_by: 'JOURNAL', verdict: 'PLACED' }])
    expect(said).toHaveLength(1)
  })

  it('Z12: the plan has been sent again meanwhile — the window says two orders are in MetaTrader, remove one', async () => {
    const order = await notPlaced()
    const planId = order.plan_card_id ?? ''
    at(AFTER + 5_000)
    read([HAND])
    const second = (await (await send(planId)).json()) as ExecutorOrder
    answer(second.id, 1, { status: 'PLACED', order: '405771860', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    tick()
    at(AFTER + 30_000)
    read([marked(order.id), marked(second.id, { ticket: 'ORDER:405771860' })])
    tick()
    expect(row(order.id).status).toBe('PLACED')
    expect(row(second.id)).toMatchObject({ status: 'PLACED', doubt: null })
    expect(said).toHaveLength(1)
    expect(said[0]?.lines).toHaveLength(2)
    expect(said[0]?.lines[1]).toBe('اکنون دو سفارش این پلن در متاتریدر است — یکی را همان‌جا بردارید.')
  })

  it('a two-target plan’s other half is no second order: the window names the one that turned up (PLAN-PARTS-2, D-1238)', async () => {
    const one = await sent({ target2_price_scaled: 418_000, part1_lots_hundredths: 3 })
    const two = listOrdersOfPlan(temp.db, one.plan_card_id ?? '').find((half) => half.part === 2)
    if (two === undefined) throw new Error('no second half')
    later(DOUBT_MS)
    answer(one.id, 1, { status: 'PLACED', order: '405771850', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.03' })
    answer(two.id, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    later(SETTLE_ABSENT_AFTER_MS)
    read([HAND])
    tick()
    expect([row(one.id).status, row(two.id).settled_by]).toEqual(['PLACED', 'JOURNAL'])
    later(2_000)
    read([HAND, marked(two.id, { volume_lots_hundredths: 2, target_scaled: 418_000 })])
    tick()
    expect(row(two.id).status).toBe('PLACED')
    expect(said).toHaveLength(1)
    expect(said[0]?.lines).toEqual([expect.stringContaining(`سفارش ${String(TICKET)} از پلن`)])
  })

  it('Z12: the resend is itself a doubt whose order the same read holds — both found, and the one window says two (m2)', async () => {
    const order = await notPlaced()
    const planId = order.plan_card_id ?? ''
    later(5_000)
    read([HAND])
    const second = (await (await send(planId)).json()) as ExecutorOrder
    later(DOUBT_MS)
    answer(second.id, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    later(2_000)
    read([marked(order.id), marked(second.id, { ticket: 'ORDER:405771860' })])
    tick()
    expect([row(order.id).status, row(second.id).status]).toEqual(['PLACED', 'PLACED'])
    expect(said).toHaveLength(1)
    expect(said[0]?.lines).toHaveLength(2)
  })

  it('Z12: the resend a doubt whose order had already ended unfilled — the window names the one order', async () => {
    const order = await notPlaced()
    const planId = order.plan_card_id ?? ''
    later(5_000)
    read([HAND])
    const second = (await (await send(planId)).json()) as ExecutorOrder
    later(DOUBT_MS)
    answer(second.id, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    later(2_000)
    read([marked(order.id), marked(second.id, { ticket: 'ORDER:405771860', state: 'EXPIRED', done_unix: NOON + 300 })])
    tick()
    expect([row(order.id).status, row(second.id).status]).toEqual(['PLACED', 'EXPIRED'])
    expect(said).toHaveLength(1)
    expect(said[0]?.lines).toHaveLength(1)
  })

  it('filled: one window; already ended unfilled: recorded, and no window — nothing is in MetaTrader', async () => {
    const order = await notPlaced()
    at(AFTER + 30_000)
    read([marked(order.id, FILLED)], { deals: [FILL] })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'FILLED', position_ticket: `POSITION:${String(TICKET)}` })
    expect(said).toHaveLength(1)

    const ended = await doubted({ entry_price_scaled: 415_100 })
    later(SETTLE_ABSENT_AFTER_MS)
    read([HAND])
    tick()
    expect(row(ended.id).settled_by).toBe('JOURNAL')
    later(30_000)
    read([marked(ended.id, { ticket: 'ORDER:405771852', state: 'EXPIRED', done_unix: NOON + 400 })])
    tick()
    expect(row(ended.id).status).toBe('EXPIRED')
    expect(said).toHaveLength(1)
  })

  it('a ticket another row of the account and login holds: not turned over, and nothing is said — one claimant, ever', async () => {
    const order = await notPlaced()
    insertExecutorOrder(temp.db, { ...order, id: 'other001', status: 'EXPIRED', refusal: null, doubt: null, settled_by: null, settled_at: null, order_ticket: `ORDER:${String(TICKET)}`, last_ack_n: 2 })
    later(30_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id)).toEqual(order)
    expect(decisions(order.id)).toHaveLength(1)
    expect(said).toEqual([])
    expect(reported).toEqual([])
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' }) // and its plan stays shut: the mark is in the read
  })

  it('a door that throws is reported, the order stays found, and nothing is said again', async () => {
    const order = await notPlaced()
    failing = true
    at(AFTER + 30_000)
    read([marked(order.id)])
    tick()
    expect(reported).toHaveLength(1)
    expect(row(order.id).status).toBe('PLACED')
    failing = false
    tick()
    expect(said).toEqual([])
    expect(reported).toHaveLength(1)
  })
})

describe('S7 judges the read itself, never the pass (data-integrity-reviewer B1) — mandatory', () => {
  // Red-proof: `markFreeAfter` without its mark test — the send below wrote a second request file.
  it('R4: a read after the decision holds the mark, and his send comes before any pass has seen it — refused, nothing written', async () => {
    const order = await notPlaced()
    const planId = order.plan_card_id ?? ''
    at(AFTER + 5_000)
    read([HAND])
    expect(await s7(planId)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
    at(AFTER + 10_000)
    read([HAND, marked(order.id)]) // the guard's tick; the pass's comes up to 5 s later
    const answered = await send(planId)
    expect(answered.status).toBe(409)
    expect(await s7(planId)).toEqual({ key: 'settle-read' })
    expect(requests()).toHaveLength(1)
    expect(row(order.id).status).toBe('REFUSED')
    tick()
    expect(row(order.id).status).toBe('PLACED')
    expect(await s7(planId)).toMatchObject({ key: 'plan-live' })
  })

  it('R3: decided not placed, and a send before any read after it — refused, nothing written', async () => {
    const order = await doubted()
    at(DOUBT_MS + 5_000)
    read([HAND])
    settleNotPlaced(temp.db, { id: order.id, n: 1, at: now.toISOString(), readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE_REFUSALS })
    expect((await send(order.plan_card_id ?? '')).status).toBe(409)
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    expect(requests()).toHaveLength(1)
  })

  it('Z20: a read that carries no mark fields frees it by DEALS-1’s rule — any read after the decision (N4)', async () => {
    const order = await doubted()
    at(DOUBT_MS + 5_000)
    settleNotPlaced(temp.db, { id: order.id, n: 1, at: now.toISOString(), readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE_REFUSALS })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    at(DOUBT_MS + 10_000)
    const bare = Object.fromEntries(Object.entries(HAND).filter(([key]) => key !== 'magic' && key !== 'comment')) as DayOrder
    read([bare], { connected: null })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
  })
})

describe('Z18, R11 — an either/or alternative is not sent while the order may be in MetaTrader', () => {
  async function siblings(): Promise<{ order: ExecutorOrder; sibling: Card }> {
    const card = plan()
    const sibling = plan({ entry_price_scaled: 415_100 })
    setScenario(temp.db, card.id, sibling.id, { newId: () => testId('group'), at: INSTANT })
    const response = await send(card.id)
    expect(response.status).toBe(201)
    const order = (await response.json()) as ExecutorOrder
    at(DOUBT_MS)
    answer(order.id, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    return { order: row(order.id), sibling }
  }

  it('a doubt refuses it — past its order’s window too; no read frees it before the doubt is settled', async () => {
    const { order, sibling } = await siblings()
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    expect((await send(sibling.id)).status).toBe(409)
    expect(requests()).toHaveLength(1)
    at(AFTER)
    for (const more of [{}, { connected: false }, { refused: 1 }, { login: LOGIN + 1 }] as const) {
      read([HAND], more) // the whole one too: the pass has not decided on it yet
      expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    }
    read([HAND], { refused: 1 })
    tick()
    expect(row(order.id).settled_by).toBeNull()
    at(5 * 3_600_000)
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
  })

  it('a doubt settled not placed refuses it until a read after the decision shows no trace of the order', async () => {
    const { order, sibling } = await siblings()
    at(AFTER)
    read([HAND])
    tick()
    expect(row(order.id).settled_by).toBe('JOURNAL')
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    at(AFTER + 5_000)
    read([HAND, marked(order.id)])
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' }) // the read holds the mark, no pass has seen it (B1)
    read([HAND], { connected: false })
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    read([HAND])
    expect(await s7(sibling.id)).toEqual({ key: 'no-live' })
    expect((await send(sibling.id)).status).toBe(201)
  })

  it('found: PLACED still refuses it, an end frees it', async () => {
    const { order, sibling } = await siblings()
    at(DOUBT_MS + 2_000)
    read([marked(order.id)])
    tick()
    expect(await s7(sibling.id)).toEqual({ key: 'sibling-live' })
    at(DOUBT_MS + 10_000)
    read([marked(order.id, { state: 'EXPIRED', done_unix: NOON + 65 })])
    tick()
    read([marked(order.id, { state: 'EXPIRED', done_unix: NOON + 65 })])
    expect(await s7(sibling.id)).toEqual({ key: 'no-live' })
  })
})

describe('a failure is reported once, not every tick', () => {
  it('Z14c, N5: the clock stepped back before the read — the decision’s own CHECK refuses it, nothing half-written; caught up, it settles', async () => {
    const order = await doubted()
    at(DOUBT_MS + 10_000)
    read([marked(order.id)])
    at(DOUBT_MS + 4_000) // stepped back before the read it judges
    tick()
    tick()
    tick()
    expect(reported).toHaveLength(1)
    expect(String(reported[0])).toMatch(/executor_settlement_read_is_utc/)
    expect(row(order.id)).toEqual(order)
    expect(decisions(order.id)).toEqual([])
    at(DOUBT_MS + 11_000)
    tick()
    expect(row(order.id).status).toBe('PLACED')
    expect(reported).toHaveLength(1)
  })

  it('one row that throws holds no other back, nor the cancels after it', async () => {
    const bad = await notPlaced()
    const good = await doubted({ entry_price_scaled: 415_100 })
    temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run(now.toISOString(), good.plan_card_id)
    failing = true // the window of the first row's overturn cannot be started
    later(20_000)
    read([marked(bad.id), marked(good.id, { ticket: 'ORDER:405771860' })])
    tick()
    expect(reported).toHaveLength(1)
    expect(row(bad.id).status).toBe('PLACED')
    expect(row(good.id)).toMatchObject({ status: 'PLACED', cancel_reason: 'PLAN_CLOSED' })
  })

  it('m3: its request file cannot be read — reported once, nothing «not placed»; and its order is found all the same', async () => {
    const order = await doubted()
    const file = path.join(folder, `req-${String(LOGIN)}-${order.id}.txt`)
    fs.rmSync(file)
    fs.mkdirSync(file) // a read of it throws
    at(AFTER)
    read([HAND])
    tick()
    tick()
    expect(reported).toHaveLength(1)
    expect(row(order.id)).toEqual(order)
    later(2_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id).status).toBe('PLACED')
    expect(reported).toHaveLength(1)
    fs.rmdirSync(file)
  })
})

describe('the ends key after an adoption — DEALS-1’s count only ever rises (data-integrity-reviewer’s m1)', () => {
  // Red-proof: the decisions not counted (`executorJudgings`) — S7 below answered «resend» on a read made before the end.
  it('an adoption, then an end on a clock stepped back: never an earlier key again — S7 waits for a read after that end', async () => {
    const placed = await sent()
    answer(placed.id, 1, { status: 'PLACED', order: '405771860', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    tick()
    const keys = [endsKeyOf(judgings.endsOf(accountId))]
    const order = await doubted({ entry_price_scaled: 415_100 })
    keys.push(endsKeyOf(judgings.endsOf(accountId)))
    const ended = await sent({ entry_price_scaled: 415_200 })
    later(10_000)
    answer(ended.id, 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    tick()
    const ENDED_AT = now.getTime() - NOW.getTime()
    keys.push(endsKeyOf(judgings.endsOf(accountId)))
    later(2_000)
    read([marked(order.id), marked('plain', { ticket: 'ORDER:405771860' })])
    later(3_000)
    tick()
    expect(row(order.id).status).toBe('PLACED') // the count of ended rows fell
    keys.push(endsKeyOf(judgings.endsOf(accountId)))
    // The guard's read of that tick is not made; the clock steps back before the latest end; the EA answers another's removal.
    at(ENDED_AT - 1_000)
    answer(placed.id, 2, { status: 'REMOVED', order: '405771860' })
    tick()
    expect(row(placed.id).status).toBe('REMOVED')
    keys.push(endsKeyOf(judgings.endsOf(accountId)))
    expect(new Set(keys).size).toBe(keys.length)
    expect(await s7(placed.plan_card_id)).toEqual({ key: 'no-facts' })
    expect((await send(placed.plan_card_id ?? '')).status).toBe(409)
  })
})

describe('Z19, R10 — a restore of an older file over an adopted row', () => {
  it('the row is a doubt again, and the next read adopts it again', async () => {
    const order = await doubted()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, now).backup
    at(DOUBT_MS + 2_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id).status).toBe('PLACED')
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, now, stored.name)
    expect(row(order.id)).toMatchObject({ status: 'REFUSED', doubt: null, settled_by: null })
    expect(decisions(order.id)).toEqual([])
    at(DOUBT_MS + 8_000)
    read([marked(order.id)])
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', settled_by: 'JOURNAL' })
    expect(decisions(order.id)).toHaveLength(1)
  })
})

describe('what the step leaves alone', () => {
  it('a definite refusal, a SENT order, and an ended one — whatever the read holds', async () => {
    const algo = await doubted({}, { reason: 'SEND_FAILED', code: 10_027 })
    const order = await sent({ entry_price_scaled: 415_100 })
    const ended = insertExecutorOrder(temp.db, { ...algo, id: 'ended001', status: 'EXPIRED', refusal: null, retcode: null, order_ticket: 'ORDER:405771870', last_ack_n: 2 })
    later(20_000)
    read([marked(algo.id), marked(order.id, { ticket: 'ORDER:405771852' }), marked(ended.id, { ticket: 'ORDER:405771870' })])
    tick()
    expect(row(algo.id)).toEqual(algo)
    expect(row(order.id)).toMatchObject({ status: 'SENT', doubt: null })
    expect(row(ended.id)).toEqual(ended)
    expect(listAllSettlements(temp.db)).toEqual([])
    expect(request(order.id)?.op).toBe('PLACE')
  })
})

/** **A settlement is untouched by a pause** (PAUSE-1, D-1121): a doubt a read finds waiting is settled exactly as on any day. */
describe('PAUSE-1 — a pause and EXEC-SENT-1’s settling', () => {
  it('found waiting by a read while the day is paused: PLACED, decided by the journal — nothing sent, nothing cancelled', async () => {
    const order = await doubted()
    pauseFrom(temp.db, accountId, now, new Date(now.getTime() + 2 * 3_600_000))
    const before = requests()
    at(DOUBT_MS + 2_000)
    read([HAND, marked(order.id)])
    at(DOUBT_MS + 5_000)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', doubt: 'SEND_FAILED', settled_by: 'JOURNAL', cancel_id: null })
    expect(decisions(order.id)).toHaveLength(1)
    expect(requests()).toEqual(before)
  })
})
