import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { SETTLE_ABSENT_AFTER_MS } from '../../shared/executor/settle.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DayOrder, OrdersRead } from '../../shared/schemas/day-order.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import { liveUntilMs, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import { localRequestGuard } from '../http/local-request.ts'
import { endsKeyOf, type JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { getExecutorOrder, insertExecutorOrder } from '../repository/executor-orders.ts'
import { listAllSettlements, settleFound, settleNotPlaced } from '../repository/executor-settles.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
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
 * **His word on a send MetaTrader answered unclearly** (EXEC-SENT-1, D-1105; the plan's §2.5, §2.6 and §7.2) — the route, the
 * ledger and the gates over a temp journal; the EA is played by this file in a temp folder, never his MetaTrader folder (rule
 * 18). `read` hands a judging on exactly as the guard does; the pass runs only where a case ticks it. The races that are his
 * presses': R2 (his word and the journal's in one moment), R3, R4, R5 (a «نیست» beside a read that shows the order), R9 (a
 * «هست» whose order fills before the next read). Broker UTC+3; the send at noon, MetaTrader's unclear answer a minute later.
 *
 * Red-proofed against this file alone, beside the cases that name theirs: the journal's read not judged first (R5); the mark
 * not looked for where no verdict came; the read set aside not looked at; a read stamped ahead of the press accepted, and one
 * of its very moment; a clock before the order's writing; each clause of `candidateOf`; the swap's own guard and its ticket's; a
 * swap that changed nothing answered as recorded, or as settled; the chart not following; the decision's read left out, or one
 * given to «نیست»; a word taken on a row that is no doubt; the guard admitting another site. **Two held by a second guard, proved
 * together with it:** a plan freed by the read before the word — `answering` has set that read aside (alone, red in
 * `settle.test.ts`); the decisions left out of the ends key — the row's own moment moves it, but not on a clock stepped back.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const MAGIC = 26_102_201
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock
const DOUBT_MS = 60_000
const TICKET = 405_771_851
const ORDER = `ORDER:${String(TICKET)}`
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const OPENED = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let accountId: string
let due: DueReads
let judgings: ExecutorJudgings
let pass: ExecutorPass
let kept: { readonly deals: readonly Deal[]; readonly atMs: number; readonly ends: string; readonly orders: OrdersRead | null }
let reported: unknown[]
let said: Parameters<CancelNoticeDoor['say']>[0][]
/** What happens between his press's read of the row and its swap — the one seam of a synchronous step (R2). */
let meanwhile: () => void

let serial = 0
const judgedOf = (id: string): JudgedDay | null => {
  const judged = judgings.judgedOf(id)
  meanwhile()
  return judged
}
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf, now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial % 256, Math.floor(serial / 256), 7, 3, 4, 5, 6, 7]) },
  notice: { say: (request) => { said.push(request) }, language: () => 'fa' }, due,
})

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-settle-owner-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  reported = []
  said = []
  meanwhile = () => undefined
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
  vi.restoreAllMocks()
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const heartbeat = (): string => path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
const beat = (): void => {
  fs.writeFileSync(heartbeat(), formatHeartbeat({ login: LOGIN, mode: 'LIVE', enabled: true, trade_allowed: true, magic: MAGIC, version: '1.02' }, '2026-10-12T12:00:00'))
  const when = new Date(now.getTime() - 2_000)
  fs.utimesSync(heartbeat(), when, when)
}
const judge = (): void => {
  const guard = facts()
  judgings.onJudged({ accountId, facts: guard, evaluation: evaluate(guard, []), deals: kept.deals, dealsAtMs: kept.atMs, dealsEnds: kept.ends, ordersRead: kept.orders, atMs: now.getTime() })
}
/** A deals read of this moment, as `deals-cache.ts` stamps it: never at or before an end it followed. */
function read(orders: readonly DayOrder[], more: { readonly deals?: readonly Deal[] } & Partial<OrdersRead> = {}): void {
  const { deals = [], ...wholeness } = more
  const mark = judgings.endsOf(accountId)
  kept = { deals: [OPENED, ...deals], atMs: Math.max(now.getTime(), (mark.latestMs ?? -Infinity) + 1), ends: endsKeyOf(mark), orders: { login: LOGIN, orders, refused: 0, connected: true, ...wholeness } }
  judge()
}
/** That long after the moment it is — the guard still judging, on the read it keeps. */
const later = (ms: number): void => {
  now = new Date(now.getTime() + ms)
  beat()
  judge()
}
const tick = (): void => { pass.tick() }
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const requestPath = (id: string): string => path.join(folder, `req-${String(LOGIN)}-${id}.txt`)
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
const send = (planId: string | null) => app().request(`/api/executor/plans/${planId ?? ''}/send`, json({}))
const settle = (id: string, body: unknown) => app().request(`/api/executor/orders/${id}/settle`, json(body))
/** His press, answered: the status and the body as the page reads them. */
const press = async (id: string, body: unknown): Promise<readonly [number, unknown]> => {
  const response = await settle(id, body)
  return [response.status, await response.json()]
}
const NOT_THERE = { said: 'NOT_PLACED' } as const
const THERE = { said: 'PLACED', ticket: ORDER } as const
const SETTLED = [409, { refused: 'settled' }]
const NO_CANDIDATE = [409, { refused: 'not-a-candidate' }]
const s7 = async (planId: string | null): Promise<unknown> => {
  const answered = (await (await app().request(`/api/executor/plans/${planId ?? ''}/preflight`)).json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
  return answered.verdict.rows.find((one) => one.gate === 'S7')?.reason
}
const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)

/** An order as MetaTrader's read holds it, with the EA's mark of that request. */
const marked = (id: string, more: Partial<DayOrder> = {}): DayOrder => ({
  ticket: ORDER, symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'PLACED', setup_unix: NOON + 2, done_unix: null,
  position_id: null, volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: 417_000, magic: MAGIC, comment: `H#${id}`, ...more,
})
const HAND: DayOrder = marked('handhand', { ticket: 'ORDER:405770001', magic: 0, comment: '' })
/** The same order with its two fields taken out — a connector before D-1101. */
const bare = (order: DayOrder): DayOrder => Object.fromEntries(Object.entries(order).filter(([key]) => key !== 'magic' && key !== 'comment')) as DayOrder
/** Its order as a broker that rewrites comments would show it: the EA's magic, and no mark. */
const unmarked = (id: string, more: Partial<DayOrder> = {}): DayOrder => marked(id, { comment: '', ...more })
const FILL = deal({ entry: 'IN', order: TICKET, position_id: TICKET, volume_lots_hundredths: 5, broker_time_unix: NOON + 127 })
const FILLED = { state: 'FILLED', position_id: TICKET, done_unix: NOON + 127 } as const

async function sent(more: Partial<Card> = {}): Promise<ExecutorOrder> {
  const response = await send(plan(more).id)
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
/** A doubt, then — two seconds on — a read of MetaTrader; and a second later his press. */
async function doubtAndRead(orders: (id: string) => readonly DayOrder[], more: Parameters<typeof read>[1] = {}): Promise<ExecutorOrder> {
  const order = await doubted()
  later(2_000)
  read(orders(order.id), more)
  later(1_000)
  return order
}
const onChart = (order: ExecutorOrder): unknown => getCard(temp.db, order.plan_card_id ?? '')?.show_on_chart

describe('«در متاتریدر نیست»', () => {
  // Red-proof: `readAt` given to his «نیست» — its decision below carried a read he did not need.
  it('recorded as his, the EA’s words kept; R3: the plan waits for one read after it, and then is sent again', async () => {
    const order = await doubtAndRead(() => [HAND])
    const before = endsKeyOf(judgings.endsOf(accountId))
    const response = await settle(order.id, NOT_THERE)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(row(order.id))
    expect(row(order.id)).toEqual({ ...order, doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: now.toISOString(), updated_at: now.toISOString() })
    expect(decisions(order.id)).toEqual([{
      order_id: order.id, seq: 1, decided_by: 'OWNER', verdict: 'NOT_PLACED', order_ticket: null, position_ticket: null, ended_broker: null,
      decided_at: now.toISOString(), read_at: null, prior_status: 'REFUSED', prior_refusal: 'SEND_FAILED', prior_retcode: 10_031, prior_ended_broker: '2026-10-12T12:01:00',
    }])
    expect(endsKeyOf(judgings.endsOf(accountId))).not.toBe(before) // what asks the guard for the read
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    expect((await send(order.plan_card_id)).status).toBe(409)
    expect(requests()).toHaveLength(1)
    later(5_000)
    read([HAND])
    expect(await s7(order.plan_card_id)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
    expect((await send(order.plan_card_id)).status).toBe(201)
    expect(requests()).toHaveLength(2)
    expect([said, reported, cancels()]).toEqual([[], [], []])
  })

  it('with no judging at all — the network off, the guard off: recorded; the plan stays shut until a connected read (H3)', async () => {
    const order = await doubted()
    now = new Date(now.getTime() + 60_000)
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    later(5_000)
    read([HAND], { connected: false })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    later(5_000)
    read([HAND])
    expect(await s7(order.plan_card_id)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
  })

  it('DUPLICATE_ID is a doubt too: his word settles it, its own refusal kept', async () => {
    const order = await doubted({}, { reason: 'DUPLICATE_ID', code: null })
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    expect(row(order.id)).toMatchObject({ status: 'REFUSED', refusal: 'DUPLICATE_ID', doubt: 'DUPLICATE_ID', settled_by: 'OWNER' })
  })

  it('a connector that reads no marks: any read after his word frees the plan (N4)', async () => {
    const order = await doubtAndRead((id) => [bare(marked(id))], { connected: null })
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    later(5_000)
    read([bare(HAND)], { connected: null })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
  })

  it('its reads are asked for as the journal’s own: a minute, five minutes, and its order’s end', async () => {
    const order = await doubtAndRead(() => [HAND])
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    tick()
    const asked = due.of(accountId)
    later(SETTLE_ABSENT_AFTER_MS)
    tick()
    expect(due.of(accountId)).toBe(asked + 1)
    later(5 * 60_000 - SETTLE_ABSENT_AFTER_MS)
    tick()
    expect(due.of(accountId)).toBe(asked + 2)
    later(liveUntilMs(order) - now.getTime() - 1)
    tick()
    expect(due.of(accountId)).toBe(asked + 2)
    later(1)
    tick()
    expect(due.of(accountId)).toBe(asked + 3)
  })

  // Red-proof: the decisions left out of the ends key — nothing asked the guard for the read that frees the plan.
  it('the clock stepped back behind another order’s end: his decision asks for its read all the same', async () => {
    const order = await doubted()
    const other = await sent({ entry_price_scaled: 415_100 })
    later(10 * 60_000)
    answer(other.id, 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    tick()
    now = new Date(now.getTime() - 5 * 60_000)
    const before = endsKeyOf(judgings.endsOf(accountId))
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    expect(Date.parse(row(order.id).updated_at)).toBeLessThan(Date.parse(row(other.id).updated_at))
    expect(endsKeyOf(judgings.endsOf(accountId))).not.toBe(before)
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
  })
})

describe('R5 — «نیست» while the journal’s latest read shows the order', () => {
  // Red-proof: the read not judged first — his word was recorded beside a read that held the order.
  it.each([
    ['waiting', {}, [], { status: 'PLACED', position_ticket: null, ended_broker: null }, 1],
    ['filled', FILLED, [FILL], { status: 'FILLED', position_ticket: `POSITION:${String(TICKET)}`, ended_broker: '2026-10-12T12:02:07' }, 0],
    ['expired', { state: 'EXPIRED', done_unix: NOON + 100 }, [], { status: 'EXPIRED', position_ticket: null, ended_broker: '2026-10-12T12:01:40' }, 0],
    ['cancelled', { state: 'CANCELED', done_unix: NOON + 100 }, [], { status: 'REMOVED', position_ticket: null, ended_broker: '2026-10-12T12:01:40' }, 0],
  ] as const)('%s: the journal finds it at once, his word is not recorded, and the page is told (409 settled)', async (_how, shown, deals, found, chart) => {
    const order = await doubtAndRead((id) => [HAND, marked(id, shown)], { deals })
    const readAt = new Date(kept.atMs).toISOString()
    expect(await press(order.id, NOT_THERE)).toEqual(SETTLED)
    expect(row(order.id)).toMatchObject({ ...found, refusal: null, order_ticket: ORDER, doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: now.toISOString() })
    expect(decisions(order.id)).toMatchObject([{ decided_by: 'JOURNAL', verdict: found.status, read_at: readAt, prior_status: 'REFUSED' }])
    expect(onChart(order)).toBe(chart)
    tick()
    expect(decisions(order.id)).toHaveLength(1)
    expect([said, reported]).toEqual([[], []])
  })

  it('the guard has stopped, its last read shows it: what MetaTrader showed is not overruled by the judging’s age', async () => {
    const order = await doubtAndRead((id) => [marked(id)])
    now = new Date(now.getTime() + 10 * 60_000)
    expect(await press(order.id, NOT_THERE)).toEqual(SETTLED)
    expect(row(order.id)).toMatchObject({ status: 'PLACED', settled_by: 'JOURNAL' })
  })

  // Red-proof: the mark not looked for where no verdict came — each was recorded «not placed» beside a read that shows it.
  it.each([
    ['another live card holds that order as its own (V7)', (id: string) => [marked(id)], true],
    ['two orders carry the mark (V8)', (id: string) => [marked(id), marked(id, { ticket: 'ORDER:405771852' })], false],
    ['the mark under another magic (V8)', (id: string) => [marked(id, { magic: 777 })], false],
    ['filled, its deal not in the read yet (V10)', (id: string) => [marked(id, FILLED)], false],
  ] as const)('%s: nothing is recorded (409 not-a-candidate)', async (_why, orders, heldByAnother) => {
    if (heldByAnother) plan({ mt5_ticket: ORDER, plan_source: 'PENDING_ORDER' })
    const order = await doubtAndRead(orders)
    expect(await press(order.id, NOT_THERE)).toEqual(NO_CANDIDATE)
    expect(row(order.id)).toEqual(order)
    expect(decisions(order.id)).toEqual([])
  })

  // Red-proof: only a read that answers for the latest end looked at — his word below was recorded.
  it('the read that shows it is set aside — an order ended since: nothing is recorded either', async () => {
    const order = await doubtAndRead((id) => [marked(id, FILLED)])
    const other = await sent({ entry_price_scaled: 415_100 })
    answer(other.id, 1, { status: 'REFUSED', reason: 'TOO_CLOSE' })
    later(1_000)
    tick() // an end: the kept read answers for none of it until the next one
    expect(judgings.judgedOf(accountId)?.dealsAtMs).toBeNull()
    expect(await press(order.id, NOT_THERE)).toEqual(NO_CANDIDATE)
    expect(row(order.id)).toEqual(order)
  })

  // Red-proof: `settled` answered whatever the journal's own swap did — he would be told the journal settled it, and it had not.
  it('the order it shows is another row’s already: nothing is recorded, and he is not told it was settled', async () => {
    const order = await doubtAndRead((id) => [marked(id)])
    insertExecutorOrder(temp.db, { ...order, id: 'other001', status: 'EXPIRED', refusal: null, order_ticket: ORDER, last_ack_n: 2 })
    read([marked(order.id)])
    later(1_000)
    expect(await press(order.id, NOT_THERE)).toEqual(NO_CANDIDATE)
    expect(row(order.id)).toEqual(order)
    expect(decisions(order.id)).toEqual([])
  })

  it('a read of another login shows nothing of this one’s', async () => {
    const order = await doubtAndRead((id) => [marked(id)], { login: LOGIN + 1 })
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    expect(row(order.id).settled_by).toBe('OWNER')
  })
})

describe('R4 — his «نیست», then a read that holds the mark, and a send before any pass has seen it', () => {
  // Red-proof: `markFreeAfter` without its mark test — the send below wrote a second request file.
  it('refused, nothing written; the pass turns it over, both decisions kept, one desktop window', async () => {
    const order = await doubtAndRead(() => [HAND])
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    later(5_000)
    read([HAND])
    expect(await s7(order.plan_card_id)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
    later(5_000)
    read([HAND, marked(order.id)])
    expect((await send(order.plan_card_id)).status).toBe(409)
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    expect(requests()).toHaveLength(1)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'PLACED', settled_by: 'JOURNAL' })
    expect(decisions(order.id)).toMatchObject([{ seq: 1, decided_by: 'OWNER', verdict: 'NOT_PLACED' }, { seq: 2, decided_by: 'JOURNAL', verdict: 'PLACED' }])
    expect(said).toHaveLength(1)
  })
})

describe('R2 — his word and the journal’s in one moment: the second changes nothing', () => {
  it('the journal’s came first: his press is told so, and nothing is recorded of it', async () => {
    const order = await doubtAndRead((id) => [marked(id)])
    tick()
    const found = row(order.id)
    expect(found).toMatchObject({ status: 'PLACED', settled_by: 'JOURNAL' })
    for (const body of [NOT_THERE, THERE]) expect(await press(order.id, body)).toEqual(SETTLED)
    expect(row(order.id)).toEqual(found)
    expect(decisions(order.id)).toHaveLength(1)
  })

  it('his came first: the journal’s step finds no doubt, and decides nothing again', async () => {
    const order = await doubtAndRead(() => [HAND])
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    const settled = row(order.id)
    later(SETTLE_ABSENT_AFTER_MS)
    read([HAND])
    tick()
    expect(row(order.id)).toEqual(settled)
    expect(await press(order.id, NOT_THERE)).toEqual(SETTLED) // his second press, a stale page's
    expect(decisions(order.id)).toHaveLength(1)
  })

  // Red-proofs: the swap without `settled_by IS NULL` and `doubt IS NULL` — a second decision over the journal's; a swap that
  // changed nothing answered as recorded (200).
  it.each([
    ['«نیست», the journal’s «not placed»', NOT_THERE, 'NOT_PLACED'], ['«نیست», the journal’s find', NOT_THERE, 'PLACED'],
    ['«هست», the journal’s «not placed»', THERE, 'NOT_PLACED'], ['«هست», the journal’s find', THERE, 'PLACED'],
  ] as const)('%s lands between his press’s look and its write: 409 settled, one decision, the journal’s', async (_which, body, journals) => {
    const order = await doubtAndRead((id) => (body === THERE ? [unmarked(id)] : [HAND]))
    const write = { id: order.id, n: 1, at: now.toISOString(), readAt: new Date(kept.atMs).toISOString(), from: 'SEND_FAILED', by: 'JOURNAL', definite: DEFINITE_REFUSALS } as const
    meanwhile = () => {
      meanwhile = () => undefined
      if (journals === 'NOT_PLACED') settleNotPlaced(temp.db, write)
      else settleFound(temp.db, { ...write, ticket: 'ORDER:405771899', status: 'PLACED', position: null, endedBroker: null })
    }
    expect(await press(order.id, body)).toEqual(SETTLED)
    expect(decisions(order.id)).toMatchObject([{ seq: 1, decided_by: 'JOURNAL', verdict: journals }])
    expect(row(order.id)).toMatchObject({ settled_by: 'JOURNAL', order_ticket: journals === 'PLACED' ? 'ORDER:405771899' : null })
  })

  it('an EA’s answer applied between them: the swap judges the answer it saw, and writes onto no other', async () => {
    const order = await doubtAndRead(() => [HAND])
    meanwhile = () => { temp.db.prepare('UPDATE executor_orders SET last_ack_n = 2 WHERE id = ?').run(order.id) }
    expect(await press(order.id, NOT_THERE)).toEqual(NO_CANDIDATE)
    expect(decisions(order.id)).toEqual([])
  })
})

describe('a read stamped at or after his press (the deals cache stamps one just after the latest end, a clock can step back)', () => {
  // Red-proofs: the check taken out — both presses were recorded; `>` for `>=` — the read of the very moment let one through.
  it.each([['after his press', 5_000], ['a millisecond after', 1], ['of its very moment', 0]] as const)('%s: neither word is recorded, until the clock or a read is past it', async (_when, ahead) => {
    const order = await doubtAndRead((id) => [HAND, unmarked(id)])
    const readAt = now.getTime()
    kept = { ...kept, atMs: readAt + ahead }
    judge()
    for (const body of [NOT_THERE, THERE]) expect(await press(order.id, body)).toEqual(NO_CANDIDATE)
    expect(row(order.id)).toEqual(order)
    expect(decisions(order.id)).toEqual([])
    now = new Date(readAt + ahead + 1)
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    expect(Date.parse(row(order.id).settled_at ?? '')).toBeGreaterThan(readAt + ahead)
  })
})

describe('a clock before the order’s own writing', () => {
  // Red-proof: the check taken out — the table refused the decision's moment and the route answered 500.
  it('dates no decision: 409, nothing written, for either word — and the press counts again once it has caught up', async () => {
    const order = await doubted()
    for (const body of [NOT_THERE, THERE]) {
      now = new Date(Date.parse(order.created_at) - 1)
      expect(await press(order.id, body)).toEqual(NO_CANDIDATE)
    }
    expect(row(order.id)).toEqual(order)
    now = new Date(Date.parse(order.created_at))
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
  })
})

describe('D-1104’s limits — a doubt whose one forced read could not be judged is freed by his press', () => {
  it('the minute’s read came while MetaTrader had lost its broker: nothing decided, no other asked; his press asks one, and the plan is freed', async () => {
    const order = await doubted()
    later(SETTLE_ABSENT_AFTER_MS)
    tick()
    const asked = due.of(accountId)
    read([HAND], { connected: false })
    tick()
    later(10 * 60_000)
    tick()
    expect(row(order.id)).toEqual(order) // undecided, and nothing more asked for: the plan is shut until his word
    expect(due.of(accountId)).toBe(asked)
    expect(await s7(order.plan_card_id)).toMatchObject({ key: 'plan-unknown' })
    const before = endsKeyOf(judgings.endsOf(accountId))
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    expect(endsKeyOf(judgings.endsOf(accountId))).not.toBe(before)
    later(5_000)
    read([HAND])
    expect(await s7(order.plan_card_id)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
    expect((await send(order.plan_card_id)).status).toBe(201)
  })

  it('one order the connector cannot convert stands in every read: his press settles the doubt, the plan waits for a whole read', async () => {
    const order = await doubted()
    later(SETTLE_ABSENT_AFTER_MS)
    read([HAND], { refused: 1 })
    tick()
    expect(row(order.id)).toEqual(order)
    later(1_000)
    expect((await settle(order.id, NOT_THERE)).status).toBe(200)
    later(5_000)
    read([HAND], { refused: 1 })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'settle-read' })
    later(5_000)
    read([HAND])
    expect(await s7(order.plan_card_id)).toEqual({ key: 'resend', last: 'NOT_PLACED' })
  })
})

describe('«در متاتریدر هست», and its number', () => {
  it.each([
    ['its comment rewritten by the broker', (id: string) => unmarked(id)], ['a connector that reads no marks', (id: string) => bare(marked(id))],
    ['its own mark, the journal a moment behind', (id: string) => marked(id)],
  ] as const)('%s: an order like any other from then on — found, by his word', async (_why, shown) => {
    const order = await doubtAndRead((id) => [HAND, shown(id)])
    const readAt = new Date(kept.atMs).toISOString()
    const response = await settle(order.id, THERE)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(row(order.id))
    expect(row(order.id)).toEqual({ ...order, status: 'PLACED', refusal: null, order_ticket: ORDER, ended_broker: null, doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: now.toISOString(), updated_at: now.toISOString() })
    expect(decisions(order.id)).toEqual([{
      order_id: order.id, seq: 1, decided_by: 'OWNER', verdict: 'PLACED', order_ticket: ORDER, position_ticket: null, ended_broker: null,
      decided_at: now.toISOString(), read_at: readAt, prior_status: 'REFUSED', prior_refusal: 'SEND_FAILED', prior_retcode: 10_031, prior_ended_broker: '2026-10-12T12:01:00',
    }])
    expect(onChart(order)).toBe(1)
    expect(await s7(order.plan_card_id)).toMatchObject({ key: 'plan-live' })
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    expect(cancels()).toMatchObject([{ op: 'CANCEL', target: order.id, reason: 'OWNER' }])
    answer(order.id, 2, { status: 'REMOVED', order: String(TICKET), code: 10_009, at_broker: '2026-10-12T12:02:00' })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'REMOVED', doubt: 'SEND_FAILED', last_ack_n: 2 })
    expect([said, reported]).toEqual([[], []])
  })

  it.each([
    ['filled', FILLED, [FILL], { status: 'FILLED', position_ticket: `POSITION:${String(TICKET)}`, ended_broker: '2026-10-12T12:02:07' }],
    ['expired', { state: 'EXPIRED', done_unix: NOON + 100 }, [], { status: 'EXPIRED', position_ticket: null, ended_broker: '2026-10-12T12:01:40' }],
    ['cancelled', { state: 'CANCELED', done_unix: NOON + 100 }, [], { status: 'REMOVED', position_ticket: null, ended_broker: '2026-10-12T12:01:40' }],
  ] as const)('%s: the row becomes what the read shows, not what his word says', async (_how, shown, deals, found) => {
    const order = await doubtAndRead((id) => [unmarked(id, shown)], { deals })
    expect((await settle(order.id, THERE)).status).toBe(200)
    expect(row(order.id)).toMatchObject({ ...found, refusal: null, order_ticket: ORDER, settled_by: 'OWNER' })
    expect(decisions(order.id)).toMatchObject([{ decided_by: 'OWNER', verdict: found.status, position_ticket: found.position_ticket, ended_broker: found.ended_broker }])
    expect(onChart(order)).toBe(0)
  })

  it('a short’s order is one that sells', async () => {
    const short = { direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 413_000 } as const
    const order = await doubted(short)
    later(2_000)
    read([unmarked(order.id)]) // a buy
    later(1_000)
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    read([unmarked(order.id, { placed_type: 'SELL_LIMIT', direction: 'SHORT' })])
    later(1_000)
    expect((await settle(order.id, THERE)).status).toBe(200)
  })

  // Red-proof: each clause of `candidateOf` taken out alone — its line was recorded.
  it.each([
    ['it is not in the read', () => [HAND], {}],
    ['another symbol', (id: string) => [unmarked(id, { symbol: 'EURUSD' })], {}],
    ['the other side', (id: string) => [unmarked(id, { placed_type: 'SELL_LIMIT', direction: 'SHORT' })], {}],
    ['no side at all (a close-by)', (id: string) => [unmarked(id, { placed_type: 'CLOSE_BY', direction: null })], {}],
    ['another magic: his own hand’s order', (id: string) => [unmarked(id, { magic: 0 })], {}],
    ['a magic that cannot be carried', (id: string) => [unmarked(id, { magic: null })], {}],
    ['another request’s mark', () => [marked('other001')], {}],
    ['an older order of the executor’s, its comment rewritten: set up a day before the request', (id: string) => [unmarked(id, { setup_unix: NOON - 86_400 })], {}],
    ['an older order, a connector that reads no marks: 61 s before the request', (id: string) => [bare(marked(id, { setup_unix: NOON - 61 }))], { connected: null }],
    ['another order carries this very request’s mark', (id: string) => [unmarked(id), marked(id, { ticket: 'ORDER:405771852', state: 'FILLED', position_id: 405_771_852 })], {}],
    ['a fill whose deal the read does not hold', (id: string) => [unmarked(id, FILLED)], {}],
    ['a read of another login', (id: string) => [unmarked(id)], { login: LOGIN + 1 }],
  ] as const)('409 not-a-candidate, nothing written — %s', async (_why, orders, more) => {
    const order = await doubtAndRead(orders, more)
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    expect(row(order.id)).toEqual(order)
    expect(decisions(order.id)).toEqual([])
    expect(onChart(order)).toBe(0)
  })

  it('409 — another live card holds it as its own ticket; the plan’s own card never holds it back', async () => {
    const hand = plan({ mt5_ticket: ORDER, plan_source: 'PENDING_ORDER' })
    const order = await doubtAndRead((id) => [unmarked(id)])
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    expect(row(order.id)).toEqual(order)
    temp.db.prepare('UPDATE cards SET mt5_ticket = NULL WHERE id = ?').run(hand.id)
    temp.db.prepare('UPDATE cards SET mt5_ticket = ?, plan_source = ? WHERE id = ?').run(ORDER, 'PENDING_ORDER', order.plan_card_id)
    expect((await settle(order.id, THERE)).status).toBe(200)
  })

  // Red-proof: the swap's `TICKET_FREE` — two rows of one account and login held one order.
  it('409 — another row of the account and login holds it: one claimant, ever', async () => {
    const order = await doubtAndRead((id) => [unmarked(id)])
    insertExecutorOrder(temp.db, { ...order, id: 'other001', status: 'EXPIRED', refusal: null, order_ticket: ORDER, last_ack_n: 2 })
    read([unmarked(order.id)])
    later(1_000)
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    expect(row(order.id)).toEqual(order)
  })

  it('409 — no read since the doubt, or none at all', async () => {
    const order = await doubted()
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    const before = { ...kept, atMs: Date.parse(order.updated_at), ends: endsKeyOf(judgings.endsOf(accountId)), orders: { login: LOGIN, orders: [unmarked(order.id)], refused: 0, connected: true } }
    kept = before
    later(1_000)
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    kept = { ...before, atMs: before.atMs + 1 }
    judge()
    expect((await settle(order.id, THERE)).status).toBe(200)
  })

  it('409 — its request file is gone, or cannot be read (reported): the symbol and the side are not known', async () => {
    const order = await doubtAndRead((id) => [unmarked(id)])
    const text = fs.readFileSync(requestPath(order.id), 'utf8')
    fs.rmSync(requestPath(order.id))
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    fs.mkdirSync(requestPath(order.id)) // a read of it throws
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    expect(errors).toHaveBeenCalledTimes(1)
    fs.rmdirSync(requestPath(order.id))
    expect(row(order.id)).toEqual(order)
    fs.writeFileSync(requestPath(order.id), text)
    expect((await settle(order.id, THERE)).status).toBe(200)
  })

  it('with no heartbeat only its own mark is the executor’s: a rewritten comment is nobody’s word', async () => {
    const order = await doubtAndRead((id) => [unmarked(id)])
    fs.rmSync(heartbeat())
    expect(await press(order.id, THERE)).toEqual(NO_CANDIDATE)
    read([marked(order.id)])
    now = new Date(now.getTime() + 1_000)
    expect((await settle(order.id, THERE)).status).toBe(200)
    expect(row(order.id)).toMatchObject({ status: 'PLACED', settled_by: 'OWNER' })
  })
})

describe('R9 — he names an order that fills before the next read', () => {
  it('the row takes the read’s PLACED; a deal in the next read shuts the plan at once, and the step ends the row FILLED', async () => {
    const order = await doubtAndRead((id) => [unmarked(id)])
    expect((await settle(order.id, THERE)).status).toBe(200)
    expect(row(order.id).status).toBe('PLACED')
    later(5_000)
    read([unmarked(order.id, FILLED)], { deals: [FILL] })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'plan-filled' }) // by the deals, no pass yet
    expect((await send(order.plan_card_id)).status).toBe(409)
    tick()
    expect(row(order.id)).toMatchObject({ status: 'FILLED', position_ticket: `POSITION:${String(TICKET)}`, ended_broker: '2026-10-12T12:02:07', settled_by: 'JOURNAL' })
    expect(decisions(order.id)).toMatchObject([{ decided_by: 'OWNER', verdict: 'PLACED' }, { decided_by: 'JOURNAL', verdict: 'FILLED' }])
    expect(requests()).toHaveLength(1)
  })

  it('it had filled already and the read’s order still says it waits: the same deal shuts the plan', async () => {
    const order = await doubtAndRead((id) => [unmarked(id)], { deals: [FILL] })
    expect((await settle(order.id, THERE)).status).toBe(200)
    later(5_000)
    read([unmarked(order.id)], { deals: [FILL] })
    expect(await s7(order.plan_card_id)).toEqual({ key: 'plan-filled' })
    tick()
    expect(row(order.id).status).toBe('FILLED')
  })
})

describe('what is no doubt, and what is no press', () => {
  // Red-proof: `isDoubt` not asked — his second press on a settled row (R2, above) red; with the swap's clauses out too, this case.
  it('a definite refusal, a SENT order, a placed one, an ended one: 409 settled, nothing written', async () => {
    const algo = await doubted({}, { reason: 'SEND_FAILED', code: 10_027 })
    const waiting = await sent({ entry_price_scaled: 415_100 })
    const placed = insertExecutorOrder(temp.db, { ...waiting, id: 'placed01', status: 'PLACED', order_ticket: 'ORDER:405771870', last_ack_n: 1 })
    const ended = insertExecutorOrder(temp.db, { ...waiting, id: 'ended001', status: 'EXPIRED', order_ticket: 'ORDER:405771871', last_ack_n: 2 })
    later(2_000)
    read([unmarked(algo.id)])
    later(1_000)
    for (const order of [algo, waiting, placed, ended]) {
      for (const body of [NOT_THERE, THERE]) expect(await press(order.id, body)).toEqual(SETTLED)
      expect(row(order.id)).toEqual(order)
    }
    expect(listAllSettlements(temp.db)).toEqual([])
  })

  it('no such order: 404; a body that says nothing, more, or no number: 400', async () => {
    const order = await doubted()
    expect((await settle('nosuch00', NOT_THERE)).status).toBe(404)
    for (const body of [{}, { said: 'MAYBE' }, { said: 'PLACED' }, { said: 'PLACED', ticket: '405771851' }, { said: 'PLACED', ticket: 'ORDER:0' }, { said: 'PLACED', ticket: 'DEAL:405771851' }, { ...NOT_THERE, ticket: ORDER }]) {
      expect((await settle(order.id, body)).status).toBe(400)
    }
    expect((await app().request('/api/executor/orders/NOT-AN-ID/settle', json(NOT_THERE))).status).toBe(400)
    expect(row(order.id)).toEqual(order)
  })
})

describe('the route stands behind SEC-1’s guard (C16)', () => {
  // Red-proof: the guard's line taken out of this case's app — another site's press was recorded; the real app's order is
  // `server/start/routes.integration.test.ts`'s (the guard first, before every route).
  it('another site’s press, and a rebound name’s, are refused and write nothing; his own page’s is heard', async () => {
    const order = await doubted()
    const guarded = new Hono().use('*', localRequestGuard).route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
    const from = (headers: Record<string, string>) => guarded.request(`/api/executor/orders/${order.id}/settle`, { ...json(NOT_THERE), headers: { 'Content-Type': 'application/json', ...headers } })
    expect((await from({ host: '127.0.0.1:8787', 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' })).status).toBe(403)
    expect((await from({ host: 'evil.example:8787', 'sec-fetch-site': 'same-origin', origin: 'http://evil.example:8787' })).status).toBe(403)
    expect(row(order.id)).toEqual(order)
    expect((await from({ host: '127.0.0.1:8787', 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:8787' })).status).toBe(200)
  })
})
