import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatExpiryModes, type ExpiryKind } from '../../shared/executor/expiry-report.ts'
import { formatAck, formatHeartbeat, type Ack, type PlaceRequest } from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getExecutorOrder, listAllExecutorOrders } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { NO_QUOTES, type QuoteSource } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore, type ExecutorTokenStore } from './token-store.ts'

/**
 * **His conditions at the send, the journal's side** (UX-10C, D-1016): a time always — today's rule by default, his
 * minutes or HH:MM up to it — and a Bid level judged against MetaTrader's Bid. Each is judged again at the press and a
 * ✖ **refuses: 409, no row and no file — never a condition dropped** (M4). The row and the file are one request (the
 * row first). Each end keeps the EA's moment verbatim and, for a price removal, its cause (M6). His own cancel and a
 * closed plan's reach an order of any age (M7). The EA is played by this file; its folder is a temp folder (rule 18).
 *
 * The fixture day: noon on 2026-10-12, broker UTC+3. A buy at 4150.00 with the Bid at 4155.00 — a buy limit.
 * Red-proofs, each against this file alone: the price row's version check removed (a 1.01 EA was sent a level); the
 * row's `cancel_price` taken from a second object (row and file disagree); `ended_broker` converted to UTC in `applyAck`.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000)
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const

let temp: TempDb
let folder: string
let files: ExecFiles
let accountId: string
let judged: JudgedDay
let now: Date

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-exec-cond-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  const guard = facts()
  judged = { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })], dealsAtMs: now.getTime(), atMs: now.getTime() }
  beat('1.02')
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const touch = (name: string, ageMs: number): void => {
  const at = new Date(now.getTime() - ageMs)
  fs.utimesSync(path.join(folder, name), at, at)
}
function beat(version: string, ageMs = 5_000): void {
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'LIVE', enabled: true, trade_allowed: true, magic: 26_102_201, version }, '2026-10-12T12:00:00'))
  touch(`heartbeat-${String(LOGIN)}.txt`, ageMs)
}
function expiryReport(kind: ExpiryKind, ageMs = 5_000, login = LOGIN, symbol = 'XAUUSD'): void {
  fs.writeFileSync(path.join(folder, `expiry-${String(LOGIN)}.txt`), formatExpiryModes({ login, modes: new Map([[symbol, kind], ['US30', 'GTC']]) }, '2026-10-12T12:00:00'))
  touch(`expiry-${String(LOGIN)}.txt`, ageMs)
}
/** MetaTrader's Bid 4155.00 and Ask 4155.30, `age` seconds old on the broker's clock. */
const quotes = (age = 1, bid = 415_500): QuoteSource => ({
  readQuote: (symbol) => Promise.resolve({ state: 'present', quote: { symbol, price_scale: 100, bid_scaled: bid, ask_scaled: bid + 30, quote_time: NOON - age, account_login: LOGIN, server: 'Alpari-Demo' } }),
})

type Over = Partial<ExecutorDeps & { quotes: QuoteSource; instance: JournalInstance }>
const app = (over: Over = {}) => {
  let serial = 0
  return new Hono().route('/api/executor', executorRoutes({
    db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now,
    randomBytes: () => { serial += 1; return Uint8Array.from([serial, 9, 2, 3, 4, 5, 6, 7]) }, quotes: quotes(), terminal: flatTerminal(LOGIN), ...over,
  }))
}
const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const send = (conditions: Record<string, string>, over: Over = {}, planId = plan().id) =>
  app(over).request(`/api/executor/plans/${planId}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(conditions) })
function requestOf(order: ExecutorOrder): PlaceRequest {
  const request = parseRequest(fs.readFileSync(path.join(folder, `req-${String(LOGIN)}-${order.id}.txt`), 'utf8'))
  if (request?.op !== 'PLACE') throw new Error(`no PLACE request for ${order.id}`)
  return request
}

type Body = { conditions: { sendable: boolean; rows: { condition: string; pass: boolean; reason: { key: string } }[] } }
async function refused(response: Response): Promise<string[]> {
  expect(response.status).toBe(409)
  expect(requests(), 'a ✖ wrote a request').toEqual([])
  expect(listAllExecutorOrders(temp.db), 'a ✖ wrote a row').toEqual([])
  return ((await response.json()) as Body).conditions.rows.filter((row) => !row.pass).map((row) => row.reason.key)
}

describe('the time — always present', () => {
  it('no choice of his is today’s rule: a 13-key request, expiring at the send + 60 min', async () => {
    const response = await send({})
    expect(response.status).toBe(201)
    const order = (await response.json()) as ExecutorOrder
    expect(requestOf(order)).toMatchObject({ expires_broker: '2026-10-12T13:00:00', cancel: null })
    expect(fs.readFileSync(path.join(folder, requests()[0] ?? ''), 'utf8')).not.toContain('cancel_')
  })

  // One send a case here and below: S10 (D-1209) refuses a second long gold plan while the first still waits for the EA.
  it.each([
    ['his minutes', { minutes: '30' }, '2026-10-12T12:30:00'],
    ['his HH:MM on the broker’s clock', { until: '12:45' }, '2026-10-12T12:45:00'],
  ] as const)('%s — written as the row says', async (_how, conditions, expires) => {
    const order = (await (await send(conditions)).json()) as ExecutorOrder
    expect([order.expires_broker, requestOf(order).expires_broker]).toEqual([expires, expires])
  })

  it('refused — no row, no file — before now, under five minutes, or past the trading day’s end; never moved to tomorrow', async () => {
    expect(await refused(await send({ until: '11:30' }))).toEqual(['time-before-now'])
    expect(await refused(await send({ minutes: '4' }))).toEqual(['time-too-soon'])
    expect(await refused(await send({ until: '23:46' }))).toEqual(['time-after-day'])
    expect(await refused(await send({ minutes: '706' }))).toEqual(['time-after-day'])
  })

  it('past the 60 minutes the rule gives, up to the day’s end: his time, written with the order’s own end (UX-11A2 item 6)', async () => {
    const late = (await (await send({ until: '23:45' })).json()) as ExecutorOrder
    expect([late.expires_broker, requestOf(late).expires_broker, late.expires_at]).toEqual(['2026-10-12T23:45:00', '2026-10-12T23:45:00', '2026-10-12T20:45:00.000Z'])
  })

  it('past the 60 minutes in his minutes', async () => {
    const long = (await (await send({ minutes: '61' })).json()) as ExecutorOrder
    expect(long.expires_broker).toBe('2026-10-12T13:01:00')
  })

  it('an ill-formed choice is a 400, not a guess', async () => {
    expect((await send({ minutes: '30', until: '12:45' })).status).toBe(400)
    expect((await send({ until: '24:00' })).status).toBe(400)
    expect((await send({ minutes: '0' })).status).toBe(400)
    expect(requests()).toEqual([])
  })
})

describe('the Bid level', () => {
  it('above the Bid on a buy limit: a 15-key request, GE, and its row from the same request', async () => {
    const order = (await (await send({ cancel_price: '4160.00' })).json()) as ExecutorOrder
    expect(requestOf(order).cancel).toEqual({ price: '4160.00', when: 'GE' })
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ cancel_price: '4160.00', cancel_when: 'GE', expires_broker: '2026-10-12T13:00:00' })
  })

  it('written at the symbol’s digits whatever he typed; one decimal too many is a 400', async () => {
    const order = (await (await send({ cancel_price: '4160.5' })).json()) as ExecutorOrder
    expect(requestOf(order).cancel?.price).toBe('4160.50')
    expect((await send({ cancel_price: '4160.505' })).status).toBe(400)
  })

  it('zeros beyond the symbol’s digits are the same level: the request file and the row hold the symbol’s digits, never his text (D-1212)', async () => {
    const order = (await (await send({ cancel_price: '4160.5000' })).json()) as ExecutorOrder
    expect(requestOf(order).cancel).toEqual({ price: '4160.50', when: 'GE' })
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ cancel_price: '4160.50' })
  })

  it('refused, never dropped (M4): an EA before 1.02, none running, no fresh Bid, the simulator', async () => {
    beat('1.01')
    expect(await refused(await send({ cancel_price: '4160.00' }))).toEqual(['price-ea-old'])
    beat('1.02', 31_000)
    expect(await refused(await send({ cancel_price: '4160.00' }))).toEqual(['price-ea-off'])
    beat('1.02')
    expect(await refused(await send({ cancel_price: '4160.00' }, { quotes: NO_QUOTES }))).toEqual(['price-no-bid'])
    expect(await refused(await send({ cancel_price: '4160.00' }, { quotes: quotes(11) }))).toEqual(['price-no-bid'])
    expect(await refused(await send({ cancel_price: '4160.00' }, { instance: 'SIM' }))).toEqual(['price-ea-old'])
  })

  it('refused at the Bid, dead before the fill, or past the entry', async () => {
    expect(await refused(await send({ cancel_price: '4155.00' }))).toEqual(['price-at-bid'])
    expect(await refused(await send({ cancel_price: '4152.00' }))).toEqual(['price-dead'])
    expect(await refused(await send({ cancel_price: '4149.00' }))).toEqual(['price-beyond'])
  })

  it('the preflight answers the same rows, and writes nothing', async () => {
    const response = await app().request(`/api/executor/plans/${plan().id}/preflight?cancel_price=4152.00&minutes=30`)
    const body = (await response.json()) as Body & { preview: { expires_broker: string } }
    expect(body.conditions.rows.map((row) => [row.condition, row.reason.key])).toEqual([['time', 'time-ok'], ['price', 'price-dead'], ['kind', 'kind']])
    expect(body.preview.expires_broker).toBe('2026-10-12T12:30:00')
    expect(requests()).toEqual([])
  })
})

describe('how the time is kept — the EA’s report, kept with the row (his Q2)', () => {
  it.each(['SPECIFIED', 'DAY', 'GTC'] as const)('%s, from a fresh report of this login', async (kind) => {
    expiryReport(kind)
    const order = (await (await send({})).json()) as ExecutorOrder
    expect(order.expiry_kind).toBe(kind)
  })

  const reports: [string, () => void][] = [
    ['no report', () => undefined],
    ['a stale one', () => { expiryReport('SPECIFIED', 31_000) }],
    ['another login’s', () => { expiryReport('SPECIFIED', 5_000, 12_345) }],
  ]
  it.each(reports)('not known with %s', async (_how, report) => {
    report()
    expect(((await (await send({})).json()) as ExecutorOrder).expiry_kind).toBeNull()
  })

  it('not known for a symbol the report does not list', async () => {
    expiryReport('SPECIFIED', 5_000, LOGIN, 'XAUUSD.r') // the EA lists its symbols, and this plan's is not one of them
    expect(((await (await app().request(`/api/executor/plans/${plan().id}/preflight`)).json()) as Body).conditions.rows.at(-1)?.reason).toEqual({ key: 'kind', kind: null })
  })
})

describe('each end, with the EA’s moment and its cause (M6)', () => {
  const answer = (order: ExecutorOrder, n: number, ack: Partial<Ack> & Pick<Ack, 'status' | 'at_broker'>): void => {
    const blank = { position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null, order: null } as const
    fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${order.id}-${String(n)}.txt`), formatAck({ ...blank, id: order.id, ...ack }))
  }
  const pass = () => createExecutorPass({
    db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now,
    randomBytes: () => Uint8Array.from([7, 7, 2, 3, 4, 5, 6, 7]), report: (cause) => { throw cause },
  })
  const placedWith = async (conditions: Record<string, string>): Promise<ExecutorOrder> => {
    const order = (await (await send(conditions)).json()) as ExecutorOrder
    answer(order, 1, { status: 'PLACED', at_broker: '2026-10-12T12:00:01', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    pass().tick()
    return order
  }

  it('a price removal: REMOVED, PRICE, and the EA’s broker time verbatim; nothing on the live answer before it', async () => {
    const order = await placedWith({ cancel_price: '4160.00' })
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', ended_broker: null, ended_cause: null })
    answer(order, 2, { status: 'REMOVED', at_broker: '2026-10-12T12:31:07', code: 10_009, cause: 'PRICE' })
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'REMOVED', ended_broker: '2026-10-12T12:31:07', ended_cause: 'PRICE' })
  })

  it('an expiry and a fill keep their moment and no cause', async () => {
    const expired = await placedWith({})
    answer(expired, 2, { status: 'EXPIRED', at_broker: '2026-10-12T13:00:00' })
    pass().tick()
    expect(getExecutorOrder(temp.db, expired.id)).toMatchObject({ status: 'EXPIRED', ended_broker: '2026-10-12T13:00:00', ended_cause: null })
  })

  it('a PRICE cause on an order that had no level is the EA’s mistake: recorded as removed, no cause invented', async () => {
    const order = await placedWith({})
    answer(order, 2, { status: 'REMOVED', at_broker: '2026-10-12T12:20:00', cause: 'PRICE' })
    pass().tick()
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'REMOVED', ended_broker: '2026-10-12T12:20:00', ended_cause: null })
  })
})

describe('his cancel and a closed plan’s reach an order of any age (M7)', () => {
  it('«لغو سفارش» on an order two hours old is written; so is a withdrawn plan’s', async () => {
    const first = await (async () => {
      const order = (await (await send({})).json()) as ExecutorOrder
      fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${order.id}-1.txt`), formatAck({ id: order.id, status: 'PLACED', at_broker: '2026-10-12T12:00:01', order: '385816903', position: null, type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05', code: 10_009, reason: null, cause: null }))
      return order
    })()
    const tick = () => createExecutorPass({ db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => null, now: () => now, randomBytes: () => Uint8Array.from([5, 5, 2, 3, 4, 5, 6, 7]) }).tick()
    tick()
    now = new Date(NOW.getTime() + 2 * 3_600_000)
    expect((await app().request(`/api/executor/orders/${first.id}/cancel`, { method: 'POST' })).status).toBe(201)
    expect(getExecutorOrder(temp.db, first.id)).toMatchObject({ cancel_reason: 'OWNER' })

    now = NOW
    const second = (await (await send({}, {}, plan().id)).json()) as ExecutorOrder
    fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${second.id}-1.txt`), formatAck({ id: second.id, status: 'PLACED', at_broker: '2026-10-12T12:00:02', order: '385816904', position: null, type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05', code: 10_009, reason: null, cause: null }))
    tick()
    withdrawPlan(temp.db, second.plan_card_id ?? '', { id: randomUUID(), at: INSTANT }, BY_OWNER)
    now = new Date(NOW.getTime() + 2 * 3_600_000)
    tick()
    expect(getExecutorOrder(temp.db, second.id)).toMatchObject({ cancel_reason: 'PLAN_CLOSED' })
  })

  it('past the window with no token set, a closed plan’s old order is left alone — not refused again on every tick (reviewer’s minor 2)', async () => {
    const order = (await (await send({})).json()) as ExecutorOrder
    fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${order.id}-1.txt`), formatAck({ id: order.id, status: 'PLACED', at_broker: '2026-10-12T12:00:01', order: '385816905', position: null, type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05', code: 10_009, reason: null, cause: null }))
    const reported: unknown[] = []
    const tick = (token: ExecutorTokenStore) => createExecutorPass({
      db: temp.db, files, token, judgedOf: () => null, now: () => now, randomBytes: () => Uint8Array.from([6, 6, 2, 3, 4, 5, 6, 7]), report: (cause) => reported.push(cause),
    }).tick()
    tick(createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')))
    withdrawPlan(temp.db, order.plan_card_id ?? '', { id: randomUUID(), at: INSTANT }, BY_OWNER)
    const none: ExecutorTokenStore = { read: () => null, write: () => undefined }
    now = new Date(NOW.getTime() + 2 * 3_600_000)
    tick(none)
    tick(none)
    expect(reported).toEqual([])
    expect(getExecutorOrder(temp.db, order.id)).toMatchObject({ status: 'PLACED', cancel_id: null })
    now = new Date(NOW.getTime() + 10 * 60_000) // inside the window, a missing token is still said
    tick(none)
    expect(reported).toHaveLength(1)
  })
})
