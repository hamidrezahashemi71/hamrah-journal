import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatAck, formatHeartbeat } from '../../shared/executor/protocol.ts'
import type { SendVerdict } from '../../shared/executor/send-gates.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON, position } from '../../shared/live-guard/test-facts.ts'
import type { TerminalOrder, TerminalPosition } from '../../shared/schemas/terminal.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { listAllExecutorOrders } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { ABSENT_TERMINAL_READING, flatTerminal, snapshotOf, terminalReading, type CountingTerminal } from '../test-support/flat-terminal.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A send while MetaTrader holds orders waiting** (RISK-FRAME-1 session 2, D-1209; the plan's §1.4, §8) — the route reads the
 * terminal at the press, and a ✖ writes nothing: no request file, no ledger row. The EA is played by nobody here: nothing goes
 * near his MetaTrader folder (rule 18). The live guard's fixture day; the plan risks 52.00 (50.00 to the stop, two 1.00
 * commissions); the firm's open-risk limit 0.60 % → 60.00, so one more order of the same size leaves no room for it. S10 at the
 * press: a second leg or order of the symbol and side before break-even is refused, named (D-1209, the plan's §1.5).
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
/** A buy limit he placed by hand in MetaTrader: 0.05 lot, 10.00 to its stop — 52.00 with its two commissions. */
const HAND: TerminalOrder = {
  ticket: 'ORDER:375371967', pending_type: 'BUY_LIMIT', trigger_scaled: null, symbol: 'XAUUSD', direction: 'LONG',
  volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 414_500, stop_scaled: 413_500, target_scaled: 416_500,
}

let temp: TempDb
let folder: string
let files: ExecFiles
let judged: JudgedDay | null
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-pending-'))
  files = createExecFiles({ folder, override: true })
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write('h4mr4h-t0ken-0123456789')
  judged = judgedOf(facts({ settings: { prop_open_risk_max_bp: 60 } }))
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  const beat = new Date(NOW.getTime() - 5_000)
  fs.utimesSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), beat, beat)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

function judgedOf(guard: GuardFacts): JudgedDay {
  const opening = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  return { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [opening], dealsAtMs: NOW.getTime(), atMs: NOW.getTime() }
}

/** A new id at every send — a second send that should have been refused fails its test, never loops on one id. */
let serial = 0
const app = (terminal: CountingTerminal) => new Hono().route('/api/executor', executorRoutes({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => NOW,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial % 256, 9, 2, 3, 4, 5, 6, 7]) }, quotes: NO_QUOTES, terminal,
}))
const SHORT = { ...PLAN, direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 413_000 } as const
const planId = (card: typeof PLAN | typeof SHORT = PLAN): string => createCard(temp.db, makeCard(accountId, card), BY_OWNER).id
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-'))
type Refusal = { verdict: SendVerdict }
const rowOf = (body: Refusal, gate: string) => body.verdict.rows.find((row) => row.gate === gate)

async function press(terminal: CountingTerminal, card: typeof PLAN | typeof SHORT = PLAN): Promise<{ status: number; body: Refusal }> {
  const response = await app(terminal).request(`/api/executor/plans/${planId(card)}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  return { status: response.status, body: (await response.json()) as Refusal }
}

describe('a send with MetaTrader read at the press', () => {
  it('nothing waiting: sent, as before', async () => {
    const terminal = flatTerminal(LOGIN)
    expect((await press(terminal)).status).toBe(201)
    expect(terminal.reads()).toBe(1)
    expect(requests()).toHaveLength(1)
  })

  it('a hand-placed order waiting: S5 ✖ with the order counted — nothing written (409, no file, no row)', async () => {
    const { status, body } = await press(flatTerminal(LOGIN, { orders: [HAND] }))
    expect(status).toBe(409)
    expect(rowOf(body, 'S5')).toEqual({ gate: 'S5', pass: false, reason: { key: 'pending-low', n: 1, sum_minor: 5_200, risk_minor: 5_200, limit_minor: 6_000 } })
    expect(rowOf(body, 'S10')).toEqual({ gate: 'S10', pass: false, reason: { key: 'order-live', side: 'LONG', symbol: 'XAUUSD', ticket: 'ORDER:375371967' } })
    expect(requests()).toEqual([])
    expect(listAllExecutorOrders(temp.db)).toEqual([])
  })

  it('the dialog’s read says the same row, and writes nothing', async () => {
    const response = await app(flatTerminal(LOGIN, { orders: [HAND] })).request(`/api/executor/plans/${planId()}/preflight`)
    expect(response.status).toBe(200)
    expect(rowOf((await response.json()) as Refusal, 'S5')?.reason).toMatchObject({ key: 'pending-low', n: 1 })
    expect(listAllExecutorOrders(temp.db)).toEqual([])
  })

  it('absent is ✖, never ✓: no connector, a terminal not connected — refused, nothing written', async () => {
    const absent = await press(terminalReading(() => ABSENT_TERMINAL_READING))
    expect(absent.status).toBe(409)
    expect(rowOf(absent.body, 'S5')).toEqual({ gate: 'S5', pass: false, reason: { key: 'pending-unread' } })
    const offline = await press(flatTerminal(LOGIN, { connected: false }))
    expect(rowOf(offline.body, 'S5')?.reason.key).toBe('pending-unread')
    expect(requests()).toEqual([])
  })

  it('a position MetaTrader holds that the guard’s last read lacks: ✖ — counted nowhere, so not known', async () => {
    const opened: TerminalPosition = { ticket: 'POSITION:999000001', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: null }
    const { status, body } = await press(flatTerminal(LOGIN, { positions: [opened] }))
    expect(status).toBe(409)
    expect(rowOf(body, 'S5')).toEqual({ gate: 'S5', pass: false, reason: { key: 'positions-moved' } })
  })

  it('another account’s terminal: ✖, naming the login it is', async () => {
    const { body } = await press(flatTerminal(61_000_001))
    expect(rowOf(body, 'S5')?.reason).toEqual({ key: 'wrong-login', login: 61_000_001 })
    expect(rowOf(body, 'S10')?.reason).toEqual({ key: 'wrong-login', login: 61_000_001 })
  })
})

describe('S10 at the press — one leg at a time on a symbol and side, until break-even', () => {
  it('2026-12-16: the next long gold plan while the first is sent and not yet answered — ✖ naming it by its comment; a short one is not S10’s', async () => {
    const terminal = flatTerminal(LOGIN)
    expect((await press(terminal)).status).toBe(201)
    const [first] = listAllExecutorOrders(temp.db)
    const second = await press(terminal)
    expect(second.status).toBe(409)
    expect(rowOf(second.body, 'S10')).toEqual({ gate: 'S10', pass: false, reason: { key: 'order-live', side: 'LONG', symbol: 'XAUUSD', ticket: `H#${first?.id ?? ''}` } })
    expect(rowOf((await press(terminal, SHORT)).body, 'S10')).toEqual({ gate: 'S10', pass: true, reason: { key: 'stack-ok', side: 'SHORT', symbol: 'XAUUSD' } })
    expect([requests(), listAllExecutorOrders(temp.db)].map((written) => written.length)).toEqual([1, 1])
  })

  /**
   * The race the data-integrity-reviewer found (SEVERE, on commits 7–9): the EA's answer applied by the pass WHILE MetaTrader
   * is read — the first order PLACED since the press began, and in no snapshot. Counted still: SENT as the press began
   * (`sentNow`, before the read is awaited). Red-proof, this file alone: `sent_before` left empty in `readsFor`.
   */
  it('an order the EA answers while MetaTrader is read is counted still — S10 and S5 ✖, nothing written', async () => {
    expect((await press(flatTerminal(LOGIN))).status).toBe(201)
    const id = listAllExecutorOrders(temp.db)[0]?.id ?? ''
    const answeredMidRead = terminalReading(() => {
      const blank = { position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
      fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-1.txt`), formatAck({ ...blank, id, status: 'PLACED', order: '385816903', type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05', at_broker: '2026-10-12T12:00:05' }))
      createExecutorPass({ db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => NOW, randomBytes: () => Uint8Array.from([7, 7, 2, 3, 4, 5, 6, 7]), report: (cause) => { throw cause } }).tick()
      return snapshotOf(LOGIN) // read before the order reached MetaTrader's list
    })
    const { status, body } = await press(answeredMidRead)
    expect(listAllExecutorOrders(temp.db).map((order) => order.status)).toEqual(['PLACED'])
    expect(status).toBe(409)
    expect(rowOf(body, 'S10')?.reason).toEqual({ key: 'order-live', side: 'LONG', symbol: 'XAUUSD', ticket: `H#${id}` })
    expect(rowOf(body, 'S5')?.reason).toEqual({ key: 'pending-low', n: 1, sum_minor: 5_200, risk_minor: 5_200, limit_minor: 6_000 })
    expect(requests()).toHaveLength(1)
  })

  it('2026-12-15: a long gold leg with its stop below its entry — ✖ naming it, nothing written; at break-even, sent', async () => {
    const leg = position({ ticket: 'POSITION:415203304', entry_scaled: 415_000, stop_scaled: 414_000, volume_lots_hundredths: 1 })
    const seen: TerminalPosition = { ticket: leg.ticket, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 1, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: null }
    judged = judgedOf(facts({ positions: [leg] }))
    const before = await press(flatTerminal(LOGIN, { positions: [seen] }))
    expect([before.status, rowOf(before.body, 'S10')?.reason]).toEqual([409, { key: 'leg-before-be', side: 'LONG', symbol: 'XAUUSD', ticket: 'POSITION:415203304' }])
    expect(requests()).toEqual([])
    judged = judgedOf(facts({ positions: [{ ...leg, stop_scaled: 415_000 }] }))
    expect((await press(flatTerminal(LOGIN, { positions: [{ ...seen, stop_scaled: 415_000 }] }))).status).toBe(201)
  })
})
