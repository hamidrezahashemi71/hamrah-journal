import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { DayOrder } from '../../shared/schemas/day-order.ts'
import type { Deal, DealsReading } from '../../shared/schemas/deal.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LiveReading } from '../../shared/schemas/live.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { loopTick } from '../live/loop.ts'
import { createGuard, type Guard } from '../live/tick.ts'
import { createAccount, updateAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { getExecutorOrder, insertExecutorOrder, listExecutorPositions } from '../repository/executor-orders.ts'
import { listAllSettlements } from '../repository/executor-settles.ts'
import { saveExecRules, saveGuardSettings } from '../repository/guard-settings.ts'
import { insertBrokerClosure } from '../repository/plan-closures.ts'
import { listUnnamedOrders } from '../repository/unlinked-fills.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { createDueReads } from './due-reads.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { executorJudgings, type ExecutorJudgings } from './mount.ts'
import { createExecutorPass, type ExecutorPass } from './pass.ts'
import type { CancelNoticeDoor } from './refused-notice.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **The reads behind a settlement — made by the guard itself, counted one by one** (EXEC-SENT-1, D-1104; the plan's §2.4
 * item 4 and §7.2's Z9, Z13, Z14; data-integrity-reviewer's B1 and M1). Composed as `server/live/mount.ts` composes it: the
 * real guard (`createGuard`, its deals cache and judging, the connector faked), the executor's judgings with its due reads
 * lent in the ends mark (`executorJudgings`), the real pass and routes, and the one loop's own order — the passes first,
 * then the guard (`loopTick`). The EA is played in a temp folder, never his MetaTrader folder (rule 18).
 *
 * Red-proofs, each against this file alone, beside the cases that name theirs: the count not lent, or lent among the ends;
 * the step counting nothing; a doubt, a not-placed row's five minutes, an order's end (either state) and a cancel each
 * asking for nothing; rows of another login asking; V9 ignoring `connected`; a failed read taking the new count.
 */
const LOGIN = 53_270_668 // his demo's number: the two rows of 2026-11-24 are its own
const MAGIC = 26_102_201
const TOKEN = 'h4mr4h-t0ken-0123456789'
const BALANCE = 1_000_000

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let accountId: string
let judgings: ExecutorJudgings
let pass: ExecutorPass
let guard: Guard
let loop: () => Promise<void>
let login: number
let orders: readonly DayOrder[]
let deals: readonly Deal[]
let connected: boolean
let answers: 'present' | 'down'
let reported: unknown[]
let said: Parameters<CancelNoticeDoor['say']>[0][]
let sendable: boolean

/** MetaTrader's answer to a deals read, as the real connector shapes it — the orders with their mark, and `connected`. */
const readHistory = vi.fn((): Promise<DealsReading> => Promise.resolve(answers === 'down' ? { state: 'unreadable', detail: 'down' } : {
  state: 'present',
  snapshot: {
    ...DEALS, account: { ...DEALS.account, number: login, balance_minor: BALANCE }, deals: [...deals], clock: { samples: [], recheck: null },
    deals_refused: [], opening_orders: [], orders: [...orders], orders_refused: [], connected, balance_deals: [], balance_deal_times: [],
  },
}))
/** MetaTrader holds no position and the same balance throughout: nothing but an end or a due moment asks for a read. */
const live = (): LiveReading => ({ state: 'present', snapshot: { account: { number: login, currency: 'USD', balance_minor: BALANCE, equity_minor: BALANCE }, positions: [] } })
const reads = (): number => readHistory.mock.calls.length

let serial = 0
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: (id) => judgings.judgedOf(id), now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial % 256, Math.floor(serial / 256), 8, 3, 4, 5, 6, 7]) },
  notice: { say: (request) => { said.push(request) }, language: () => 'fa' },
})
/** The day's figures of the sendable fixture day where a case sends; everything the read brought is the guard's own. */
const day = facts()
const onJudged = (one: JudgedDay): void => { judgings.onJudged(sendable ? { ...one, facts: day, evaluation: evaluate(day, []) } : one) }

/** A start of the journal: its memory — the judgings, the due reads, the deals cache, the pass — is new. */
function start(): void {
  const due = createDueReads()
  judgings = executorJudgings(temp.db, due)
  pass = createExecutorPass({ ...deps(), due, report: (cause) => reported.push(cause) })
  guard = createGuard({
    db: temp.db, live: { readLive: () => Promise.resolve(live()) }, terminal: { readHistory }, stops: { readRecorderFiles: () => Promise.resolve(null) },
    now: () => now, newId: () => testId('alert'), deliver: () => 'never', onJudged, endsOf: (id) => judgings.endsOf(id), dayGateOf: (id, at) => judgings.dayGateOf(id, at), report: (cause) => { throw cause },
  })
  loop = loopTick({ passes: [['executor', () => { pass.tick() }]], guard, on: true, after: [], report: (cause) => { throw cause } })
}

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-settle-reads-'))
  files = createExecFiles({ folder, override: true })
  readHistory.mockClear()
  login = LOGIN
  orders = []
  deals = []
  connected = true
  answers = 'present'
  reported = []
  said = []
  sendable = false
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

function account(opened: string, offset: number, measured: string): void {
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: LOGIN, rr_min_hundredths: null, opened_on: opened })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: measured.slice(0, 10), offset_minutes: offset, measured_at: measured })
  saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 }, INSTANT)
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT) // after: the defaults hold the switch too
}
const beat = (): void => {
  const file = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(file, formatHeartbeat({ login: LOGIN, mode: 'LIVE', enabled: true, trade_allowed: true, magic: MAGIC, version: '1.02' }, '2026-10-12T12:00:00'))
  const when = new Date(now.getTime() - 2_000)
  fs.utimesSync(file, when, when)
}
const blank = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, id, at_broker: '2026-10-12T12:01:00', ...ack }))
}
const row = (id: string): ExecutorOrder => {
  const found = getExecutorOrder(temp.db, id)
  if (found === null) throw new Error(`no order ${id}`)
  return found
}
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const decisions = (id: string) => listAllSettlements(temp.db).filter((one) => one.order_id === id)
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const send = (planId: string) => app().request(`/api/executor/plans/${planId}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
const s7 = async (planId: string): Promise<unknown> => {
  const answered = (await (await app().request(`/api/executor/plans/${planId}/preflight`)).json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }
  return answered.verdict.rows.find((one) => one.gate === 'S7')?.reason
}

/**
 * **Z9 — his two «معلوم نیست» sends of 2026-11-24, shaped exactly as his journal and MetaTrader hold them** (the plan's §1.2):
 * `umb3jene` (P-942Y8, sell stop 0.11 @ 3626.80) refused 10031 at 13:01:45 and filled at 13:02:52, 67 s after the "refusal";
 * `wrns80gb` (P-VY1FE, buy limit 0.10 @ 3617.60) refused 10031 at 13:06:21, live until it expired at 13:57:00. Both cards
 * already hold their order's ticket: his day sync wrote it. Broker UTC+2 on that day.
 */
describe('Z9 — his two rows of 2026-11-24 heal from MetaTrader’s history at the first read', () => {
  const brokerUnix = (wall: string): number => Date.parse(`${wall}Z`) / 1000
  const FILLED_AT = brokerUnix('2026-11-24T13:02:52')
  const sellStop: DayOrder = {
    ticket: 'ORDER:405769028', symbol: 'XAUUSD', placed_type: 'SELL_STOP', direction: 'SHORT', state: 'FILLED', setup_unix: brokerUnix('2026-11-24T13:00:56'), done_unix: FILLED_AT,
    position_id: 405_769_028, volume_lots_hundredths: 11, price_scale: 100, entry_scaled: 362_680, stop_scaled: 363_480, target_scaled: 361_080, magic: MAGIC, comment: 'H#umb3jene',
  }
  const buyLimit: DayOrder = {
    ticket: 'ORDER:405771851', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'EXPIRED', setup_unix: brokerUnix('2026-11-24T13:05:15'), done_unix: brokerUnix('2026-11-24T13:57:00'),
    position_id: null, volume_lots_hundredths: 10, price_scale: 100, entry_scaled: 361_760, stop_scaled: 360_960, target_scaled: 363_360, magic: MAGIC, comment: 'H#wrns80gb',
  }
  const closing: DayOrder = { ...sellStop, ticket: 'ORDER:405790001', placed_type: 'BUY', direction: 'LONG', setup_unix: FILLED_AT + 900, done_unix: FILLED_AT + 900, magic: 0, comment: '[sl 3634.80]' }
  const HIS_DEALS: readonly Deal[] = [
    deal({ entry: 'IN', ticket: 'DEAL:360629116', order: 405_769_028, position_id: 405_769_028, deal_type: 'SELL', price_scaled: 362_675, volume_lots_hundredths: 11, broker_time_unix: FILLED_AT }),
    deal({ entry: 'OUT', ticket: 'DEAL:360650001', order: 405_790_001, position_id: 405_769_028, deal_type: 'BUY', price_scaled: 363_480, volume_lots_hundredths: 11, broker_time_unix: FILLED_AT + 900 }),
  ]
  const RELEASED = new Date('2026-11-30T17:30:00.000Z') // six days on: the first minutes after a release
  let sold: string
  let bought: string

  function ledger(): void {
    account('2026-10-06', 120, '2026-11-24T10:00:00+03:30')
    const card = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', day: '2026-11-24', plan_source: 'PENDING_ORDER' } as const
    sold = createCard(temp.db, makeCard(accountId, { ...card, direction: 'SHORT', entry_price_scaled: 362_680, stop_price_scaled: 363_480, target_price_scaled: 361_080, volume_lots_hundredths: 11, occurred_at: '2026-11-24T14:28:00+03:30', mt5_ticket: 'ORDER:405769028' }), BY_OWNER).id
    bought = createCard(temp.db, makeCard(accountId, { ...card, direction: 'LONG', entry_price_scaled: 361_760, stop_price_scaled: 360_960, target_price_scaled: 363_360, volume_lots_hundredths: 10, occurred_at: '2026-11-24T14:33:00+03:30', mt5_ticket: 'ORDER:405771851' }), BY_OWNER).id
    const common = {
      account_id: accountId, login: LOGIN, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null,
      cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null,
      expiry_kind: 'SPECIFIED', ended_cause: null, replaces: null, last_ack_n: 1,
    } as const
    insertExecutorOrder(temp.db, {
      ...common, id: 'umb3jene', plan_card_id: sold, risk_minor: 8_800, expires_broker: '2026-11-24T14:00:00', ended_broker: '2026-11-24T13:01:45', expires_at: '2026-11-24T12:00:00.000Z',
      created_at: '2026-11-24T11:00:55.112Z', updated_at: '2026-11-24T11:01:48.731Z',
    })
    insertExecutorOrder(temp.db, {
      ...common, id: 'wrns80gb', plan_card_id: bought, risk_minor: 8_000, expires_broker: '2026-11-24T13:57:00', ended_broker: '2026-11-24T13:06:21', expires_at: '2026-11-24T11:57:00.000Z',
      created_at: '2026-11-24T11:05:14.204Z', updated_at: '2026-11-24T11:06:23.977Z',
    })
    insertBrokerClosure(temp.db, { id: testId('closure'), card_id: bought, order_ticket: 'ORDER:405771851', order_state: 'EXPIRED', broker_time: '2026-11-24T13:57:00', closed_at: '2026-11-24T15:27:00+03:30', created_at: '2026-11-24T15:28:00+03:30' }, { by: 'sync' })
    orders = [sellStop, closing, buyLimit]
    deals = HIS_DEALS
    now = RELEASED
    beat()
    start()
  }

  // Red-proof: the onJudged line of `tick.ts` without `ordersRead` — nothing heals.
  it('P-942Y8 becomes FILLED at its first deal, P-VY1FE EXPIRED at 13:57 — by the journal, from that one read', async () => {
    ledger()
    expect(listUnnamedOrders(temp.db)).toMatchObject([{ status: 'REFUSED', refusal: 'SEND_FAILED', n: 2 }])
    await loop() // the first tick: the pass has no judging yet, the guard reads
    expect(reads()).toBe(1)
    expect(row('umb3jene').status).toBe('REFUSED')
    now = new Date(RELEASED.getTime() + 5_000)
    await loop()
    expect(row('umb3jene')).toMatchObject({
      status: 'FILLED', refusal: null, retcode: 10_031, order_ticket: 'ORDER:405769028', position_ticket: 'POSITION:405769028', ended_broker: '2026-11-24T13:02:52',
      doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: now.toISOString(), last_ack_n: 1, created_at: '2026-11-24T11:00:55.112Z',
    })
    expect(row('wrns80gb')).toMatchObject({
      status: 'EXPIRED', refusal: null, retcode: 10_031, order_ticket: 'ORDER:405771851', position_ticket: null, ended_broker: '2026-11-24T13:57:00', doubt: 'SEND_FAILED', settled_by: 'JOURNAL',
    })
    expect(listAllSettlements(temp.db)).toMatchObject([
      { order_id: 'umb3jene', seq: 1, decided_by: 'JOURNAL', verdict: 'FILLED', read_at: RELEASED.toISOString(), prior_status: 'REFUSED', prior_retcode: 10_031, prior_ended_broker: '2026-11-24T13:01:45' },
      { order_id: 'wrns80gb', seq: 1, decided_by: 'JOURNAL', verdict: 'EXPIRED', prior_ended_broker: '2026-11-24T13:06:21' },
    ])
    expect(listExecutorPositions(temp.db, accountId)).toEqual(new Set(['POSITION:405769028']))
    expect(listUnnamedOrders(temp.db)).toEqual([])
    expect(await s7(sold)).toEqual({ key: 'plan-filled' })
    // Nothing is asked of him, drawn for him, or written to the EA's folder by it.
    expect(said).toEqual([])
    expect(requests()).toEqual([])
    expect(reported).toEqual([])
  })

  it('the settlement forces one more read, then none: quiet ticks stay quiet', async () => {
    ledger()
    await loop()
    for (let tick = 1; tick <= 40; tick += 1) {
      now = new Date(RELEASED.getTime() + tick * 5_000)
      beat()
      await loop()
    }
    expect(reads()).toBe(2)
    expect(listAllSettlements(temp.db)).toHaveLength(2)
  })

  it('an older connector — no mark on its orders — leaves them exactly as they are', async () => {
    ledger()
    orders = orders.map((order) => Object.fromEntries(Object.entries(order).filter(([key]) => key !== 'magic' && key !== 'comment')) as DayOrder)
    const before = [row('umb3jene'), row('wrns80gb')]
    await loop()
    now = new Date(RELEASED.getTime() + 5_000)
    await loop()
    expect([row('umb3jene'), row('wrns80gb')]).toEqual(before)
  })

  it('the account re-bound to another login: its read can settle neither, and no read is asked for them', async () => {
    ledger()
    const before = [row('umb3jene'), row('wrns80gb')]
    login = LOGIN + 1
    updateAccount(temp.db, accountId, { mt5_account_number: login }, INSTANT)
    recordOffset(temp.db, { account_id: accountId, login, broker_day: '2026-11-29', offset_minutes: 120, measured_at: '2026-11-29T10:00:00+03:30' })
    await loop()
    now = new Date(RELEASED.getTime() + 5_000)
    await loop()
    expect(judgings.judgedOf(accountId)?.ordersRead?.login).toBe(LOGIN + 1)
    expect([row('umb3jene'), row('wrns80gb')]).toEqual(before)
    expect(reads()).toBe(1)
  })
})

const NOON_UTC = new Date((NOON - 180 * 60) * 1000) // noon on the fixture day's broker clock (UTC+3)
const OPENED = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
const CLOSED = deal({ entry: 'OUT', deal_type: 'SELL', position_id: OPENED.position_id, commission_minor: 100, broker_time_unix: NOON - 2 * 86_400 + 600 })
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const TICKET = 405_771_851
const marked = (id: string, more: Partial<DayOrder> = {}): DayOrder => ({
  ticket: `ORDER:${String(TICKET)}`, symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'PLACED', setup_unix: NOON + 2, done_unix: null, position_id: null,
  volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: 417_000, magic: MAGIC, comment: `H#${id}`, ...more,
})
const HAND = marked('handhand', { ticket: 'ORDER:405770001', magic: 0, comment: '' })
/** One look of the loop, that long after noon — the passes, then the guard. */
const look = async (ms: number): Promise<void> => {
  now = new Date(NOON_UTC.getTime() + ms)
  beat()
  await loop()
}
/** Quiet looks over a stretch, every five seconds or that far apart — how many reads MetaTrader was asked for in it. */
async function readsOver(fromMs: number, toMs: number, every = 5_000): Promise<number> {
  const before = reads()
  for (let ms = fromMs; ms <= toMs; ms += every) await look(ms)
  return reads() - before
}

/** The plan sent at noon through the real gates (its expiry 13:00), and MetaTrader's unclear answer read at +60 s. */
async function doubt(): Promise<{ id: string; planId: string }> {
  sendable = true
  account('2026-10-01', 180, '2026-10-11T12:00:00+03:30')
  orders = [HAND]
  deals = [OPENED, CLOSED]
  now = NOON_UTC
  beat()
  start()
  await look(0)
  const planId = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER).id
  const response = await send(planId)
  if (response.status !== 201) throw new Error(`the send was refused (${String(response.status)}): ${await response.text()}`)
  const { id } = (await response.json()) as ExecutorOrder
  answer(id, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
  readHistory.mockClear()
  await look(60_000) // the pass reads the answer; the guard reads the deals, as after every end
  expect(row(id)).toMatchObject({ status: 'REFUSED', refusal: 'SEND_FAILED' })
  expect(reads()).toBe(1)
  return { id, planId }
}
const DECIDED = 125_000 // the look after the one that read at +120 s

describe('Z14 — each due moment is exactly one read, and nothing else is', () => {
  // Red-proofs: the cache ignoring the due count — each «1» red; the count raised every tick, or by a row settled — each «0» red.
  it('a doubt: none until a minute after the answer, one at it — and the decision’s own', async () => {
    const { id } = await doubt()
    expect(await readsOver(65_000, 115_000)).toBe(0)
    await look(120_000)
    expect(reads()).toBe(2)
    expect(row(id).settled_by).toBeNull() // the read it made is judged by the next pass
    await look(DECIDED)
    expect(row(id)).toMatchObject({ status: 'REFUSED', settled_by: 'JOURNAL' })
    expect(reads()).toBe(3) // the decision moved an ended row: one read after it (DEALS-1)
  })

  it('a row settled not placed: a minute and five minutes after it, and at its order’s own end — then none, ever', async () => {
    const { id } = await doubt()
    await look(120_000)
    await look(DECIDED)
    expect(await readsOver(DECIDED + 5_000, DECIDED + 55_000)).toBe(0)
    expect(await readsOver(DECIDED + 60_000, DECIDED + 60_000)).toBe(1)
    expect(await readsOver(DECIDED + 65_000, DECIDED + 299_000, 26_000)).toBe(0)
    expect(await readsOver(DECIDED + 300_000, DECIDED + 300_000)).toBe(1)
    const end = Date.parse(row(id).expires_at ?? '') + 5 * 60_000 - NOON_UTC.getTime() // `liveUntilMs`
    expect(end).toBe(65 * 60_000)
    expect(await readsOver(DECIDED + 305_000, end - 1, 60_000)).toBe(0)
    expect(await readsOver(end, end)).toBe(1)
    expect(await readsOver(end + 5_000, end + 900_000, 60_000)).toBe(0)
  })

  it('a found end asks for nothing more', async () => {
    const { id } = await doubt()
    orders = [HAND, marked(id, { state: 'EXPIRED', done_unix: NOON + 90 })]
    await look(120_000) // the read of the due moment finds it
    await look(125_000)
    expect(row(id).status).toBe('EXPIRED')
    expect(await readsOver(130_000, 4_200_000, 60_000)).toBe(0)
  })

  it('an adopted order: one for the adoption, one at its own end — it ends by it — and none after', async () => {
    const { id } = await doubt()
    orders = [HAND, marked(id)]
    await look(120_000)
    expect(reads()).toBe(2)
    await look(125_000)
    expect(row(id)).toMatchObject({ status: 'PLACED', doubt: 'SEND_FAILED' })
    expect(reads()).toBe(3) // the row LEFT the ended ones, and the decision still counts: one read after it, as after any
    const end = 65 * 60_000
    expect(await readsOver(130_000, end - 1, 60_000)).toBe(0)
    orders = [HAND, marked(id, { state: 'EXPIRED', done_unix: NOON + 3_600 })]
    expect(await readsOver(end, end)).toBe(1)
    await look(end + 5_000)
    expect(row(id)).toMatchObject({ status: 'EXPIRED', ended_broker: '2026-10-12T13:00:00' })
    expect(await readsOver(end + 10_000, end + 900_000, 60_000)).toBe(0)
  })

  it('Z13: a cancel answered only on its own id — one read 15 s after it, and the order is REMOVED', async () => {
    const { id } = await doubt()
    orders = [HAND, marked(id)]
    await look(120_000)
    await look(125_000)
    expect((await app().request(`/api/executor/orders/${id}/cancel`, { method: 'POST' })).status).toBe(201)
    answer(row(id).cancel_id ?? '', 1, { status: 'REMOVED' })
    orders = [HAND, marked(id, { state: 'CANCELED', done_unix: NOON + 124 })]
    expect(await readsOver(130_000, 135_000)).toBe(0)
    expect(row(id)).toMatchObject({ status: 'PLACED', cancel_reason: 'OWNER' })
    expect(await readsOver(140_000, 140_000)).toBe(1)
    await look(145_000)
    expect(row(id)).toMatchObject({ status: 'REMOVED', ended_broker: '2026-10-12T12:02:04' })
  })

  // Red-proof: `failed()` taking the new due count — the retry line red (the minute-on read never made).
  it('a forced read that fails keeps its part: it is tried again a minute on, once, and then it is judged', async () => {
    const { id } = await doubt()
    answers = 'down'
    await look(120_000)
    expect(reads()).toBe(2)
    expect(await readsOver(125_000, 175_000)).toBe(0)
    expect(row(id).settled_by).toBeNull()
    answers = 'present'
    expect(await readsOver(180_000, 180_000)).toBe(1)
    await look(185_000)
    expect(row(id)).toMatchObject({ status: 'REFUSED', settled_by: 'JOURNAL' })
  })

  it('a restart past a due moment reads once, at its first tick — and judges that read', async () => {
    const { id } = await doubt()
    start()
    expect(await readsOver(400_000, 400_000)).toBe(1)
    await look(405_000)
    expect(row(id)).toMatchObject({ settled_by: 'JOURNAL', settled_at: now.toISOString() })
  })

  it('a doubt of another login asks for none: the account was bound to another number since', async () => {
    const { id } = await doubt()
    login = LOGIN + 1
    updateAccount(temp.db, accountId, { mt5_account_number: login }, INSTANT)
    recordOffset(temp.db, { account_id: accountId, login, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
    expect(await readsOver(65_000, 65_000)).toBe(1) // another account's balance and positions: the guard's own read
    expect(await readsOver(70_000, 180_000, 10_000)).toBe(0)
    expect(row(id)).toMatchObject({ status: 'REFUSED', settled_by: null })
  })

  it('a read taken while the terminal was off its broker decides nothing — not even at the due moment', async () => {
    const { id } = await doubt()
    connected = false
    await look(120_000)
    await look(125_000)
    expect(reads()).toBe(2)
    expect(row(id).settled_by).toBeNull()
  })
})

describe('R4 — the send gate judges the read itself, never the journal’s last pass (data-integrity-reviewer B1; mandatory)', () => {
  // Red-proofs: `markFreeAfter` without its mark test; `tick.ts`' onJudged line without `ordersRead` (the rule falls to
  // DEALS-1's, N4) — each wrote a second request file here.
  it('a send in the seconds between the guard’s read holding the mark and the next pass: refused, nothing written', async () => {
    const { id, planId } = await doubt()
    await look(120_000)
    await look(DECIDED)
    expect(await s7(planId)).toEqual({ key: 'resend', last: 'NOT_PLACED' }) // the read the decision forced: whole, connected, no mark
    orders = [HAND, marked(id)] // it turns up — the terminal only now learnt of it
    now = new Date(NOON_UTC.getTime() + DECIDED + 60_000)
    beat()
    pass.tick() // the due moment is counted …
    await guard.tick() // … and the guard reads: the read holds the mark, and no pass has seen it
    expect(row(id).status).toBe('REFUSED')
    const answered = await send(planId)
    expect(answered.status).toBe(409)
    expect(await s7(planId)).toEqual({ key: 'settle-read' })
    expect(requests()).toHaveLength(1)
    pass.tick()
    expect(row(id)).toMatchObject({ status: 'PLACED', settled_by: 'JOURNAL' })
    expect(decisions(id)).toMatchObject([{ verdict: 'NOT_PLACED' }, { verdict: 'PLACED' }])
    expect(said).toHaveLength(1)
    expect(await s7(planId)).toMatchObject({ key: 'plan-live' })
    expect(getCard(temp.db, planId)?.show_on_chart).toBe(1)
  })

  it('and between the decision and the read it forces: refused, nothing written', async () => {
    const { planId } = await doubt()
    await look(120_000)
    now = new Date(NOON_UTC.getTime() + DECIDED)
    beat()
    pass.tick() // decided by the pass; the guard has not read since
    expect((await send(planId)).status).toBe(409)
    expect(await s7(planId)).toEqual({ key: 'settle-read' })
    expect(requests()).toHaveLength(1)
    await guard.tick()
    expect((await send(planId)).status).toBe(201)
  })
})
