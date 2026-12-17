import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getExecutorOrder } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import type { CancelNoticeDoor } from './refused-notice.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A refused cancel on the desktop — once, naming the orders it leaves in MetaTrader** (EXEC-CANCEL-1, D-1090; his rulings
 * of 2026-11-23 14:34 and 14:38). The door is a recording stand-in; the EA is played by this file in a temp folder, never
 * his MetaTrader folder (rule 18), and no window is drawn (`tipWindowFor` is off in every test journal).
 *
 * - **R1** his refused cancel: one notice, in the page's last language, its broker moment; a second tick says nothing;
 * - any cancel's refusal — a closed plan's, E-6's — one notice each; E-6's removals themselves stay silent;
 * - **R11** a CANCEL_ALL refused while it removed one of its two orders in the same tick: one notice, naming the one left;
 *
 * Since EXEC-CANCEL-2 (D-1100) a journal cancel refused with a code worth another try is tried again and said only at its
 * last try (`journal-retry.integration.test.ts`, J1/J2/J13): the journal's cases here are refused with a **final** code —
 * 10027, «Algo Trading» off — so "one notice, at once, naming it" keeps its full strength (the plan's §7.3);
 * - **R13** an order that expired in the tick its cancel was refused: the refusal kept, no notice;
 * - a door that throws: reported; the refusal stays written; nothing retried.
 *
 * Red-proofed against this file alone: the notice per snapshot row inside the loop (R11 names the removed order too);
 * `markCancelRefused`'s rows counted as `changes === 1` (R11 says nothing); a notice on every read (R1's second tick).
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
let said: Parameters<CancelNoticeDoor['say']>[0][]
let language: 'fa' | 'en'
let failing: boolean

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-refused-notice-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  reported = []
  said = []
  language = 'fa'
  failing = false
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

function judgedOf(guard: GuardFacts, atMs = now.getTime()): JudgedDay {
  const opening = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
  return { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [opening], dealsAtMs: atMs, atMs }
}

const door: CancelNoticeDoor = {
  say: (request) => {
    if (failing) throw new Error('the window could not be started')
    said.push(request)
  },
  language: () => language,
}
let serial = 0
const deps = (): ExecutorDeps => ({
  db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial, 5, 2, 3, 4, 5, 6, 7]) }, notice: door,
})
const app = () => new Hono().route('/api/executor', executorRoutes({ ...deps(), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN) }))
const tick = (): void => { createExecutorPass({ ...deps(), report: (cause) => reported.push(cause) }).tick() }
const blank = { order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, id, at_broker: '2026-10-12T12:00:05', ...ack }))
}
const row = (id: string): ExecutorOrder => {
  const found = getExecutorOrder(temp.db, id)
  if (found === null) throw new Error(`no order ${id}`)
  return found
}

/** A plan sent and answered PLACED at noon, its order ticket its own. */
async function placed(more: Partial<Card> = {}, ticket = '405048097'): Promise<ExecutorOrder> {
  const plan = createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER)
  const response = await app().request(`/api/executor/plans/${plan.id}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  expect(response.status).toBe(201)
  const order = (await response.json()) as ExecutorOrder
  answer(order.id, 1, { status: 'PLACED', order: ticket, type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
  tick()
  return row(order.id)
}

const HIS_WORDS = 'متاتریدر لغو سفارش XAUUSD خرید 0.05 را نپذیرفت: متاتریدر به سرور بروکر وصل نبود (کد 10031) — سفارش هنوز در متاتریدر است.'
/** A code no try can change (EXEC-CANCEL-2): the journal's own refusal is then said at once, in today's sentence. */
const FINAL_WORDS = 'متاتریدر لغو سفارش XAUUSD خرید 0.05 را نپذیرفت: الگو تریدینگ در متاتریدر خاموش است (Ctrl+E) (کد 10027) — سفارش هنوز در متاتریدر است.'

describe('R1 — his refused cancel on the desktop, once', () => {
  it('one notice: the true reason with its code, the broker moment, the ✖ in danger, until closed; a second tick says nothing', async () => {
    const order = await placed()
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031, at_broker: '2026-10-12T12:00:02' })
    tick()
    expect(said).toEqual([{ lines: [HIS_WORDS], quiet: '12:00 بروکر', mark: 'danger', stay: 'until-closed' }])
    tick()
    tick()
    expect(said).toHaveLength(1)
    expect(reported).toEqual([])
  })

  it('in the language the page last reported', async () => {
    language = 'en'
    const order = await placed()
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'DISABLED' })
    tick()
    expect(said.map((one) => one.lines[0])).toEqual(['MetaTrader refused to cancel XAUUSD buy 0.05: the executor is switched off — the order is still in MetaTrader.'])
  })
})

describe('any cancel’s refusal — each leaves an order the journal meant to remove', () => {
  it('a closed plan’s: one notice', async () => {
    const order = await placed()
    temp.db.prepare('UPDATE cards SET missed_at = ? WHERE id = ?').run(now.toISOString(), order.plan_card_id)
    tick()
    expect(row(order.id).cancel_reason).toBe('PLAN_CLOSED')
    expect(said).toEqual([]) // the cancel itself is silent
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_027 })
    tick()
    expect(said.map((one) => one.lines[0])).toEqual([FINAL_WORDS])
  })

  it('E-6’s: its removal silent (2026-10-23), its refusal one notice', async () => {
    const order = await placed()
    judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }))
    tick()
    expect(row(order.id).cancel_reason).toBe('GATE_R29')
    expect(said).toEqual([])
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_027 })
    tick()
    tick()
    expect(said.map((one) => one.lines[0])).toEqual([FINAL_WORDS])
  })
})

describe('R11 — a CANCEL_ALL refused, one of its orders removed in the same tick (data-integrity-reviewer’s MAJOR 2)', () => {
  it('one notice, naming only the order still placed', async () => {
    const left = await placed({}, '405048097')
    const gone = await placed({}, '405048098')
    judged = judgedOf(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }))
    tick()
    const cancelAll = row(left.id).cancel_id ?? ''
    expect(row(gone.id).cancel_id).toBe(cancelAll)
    // The EA removed the later order, could not remove the first, and refused the CANCEL_ALL (RemoveAllOwn).
    answer(gone.id, 2, { status: 'REMOVED', order: '405048098' })
    answer(cancelAll, 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_027 })
    tick()
    expect(row(gone.id)).toMatchObject({ status: 'REMOVED', cancel_refusal: 'SEND_FAILED' })
    expect(row(left.id)).toMatchObject({ status: 'PLACED', cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_027 })
    expect(said.map((one) => one.lines[0])).toEqual([FINAL_WORDS])
    tick()
    expect(said).toHaveLength(1)
  })
})

describe('R13 — an order that ended in the tick its cancel was refused', () => {
  it('keeps the refusal and says nothing: it is not still in MetaTrader', async () => {
    const order = await placed()
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    answer(order.id, 2, { status: 'EXPIRED', order: '405048097' })
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    expect(row(order.id)).toMatchObject({ status: 'EXPIRED', cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })
    expect(said).toEqual([])
  })
})

describe('a door that throws', () => {
  it('is reported; the refusal stays written; nothing is retried', async () => {
    failing = true
    const order = await placed()
    expect((await app().request(`/api/executor/orders/${order.id}/cancel`, { method: 'POST' })).status).toBe(201)
    answer(row(order.id).cancel_id ?? '', 1, { status: 'REFUSED', reason: 'SEND_FAILED', code: 10_031 })
    tick()
    expect(reported).toHaveLength(1)
    expect(row(order.id)).toMatchObject({ cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })
    failing = false
    tick()
    expect(said).toEqual([])
  })
})
