import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { formatAck, formatHeartbeat, type Ack } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Deal, DealsReading } from '../../shared/schemas/deal.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LiveReading } from '../../shared/schemas/live.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createGuard, type Guard } from '../live/tick.ts'
import { createLapsePass } from '../plan-lapse/pass.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getExecutorOrder } from '../repository/executor-orders.ts'
import { saveExecRules, saveGuardSettings } from '../repository/guard-settings.ts'
import { getClosure } from '../repository/plan-closures.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createInstrumentAuto } from '../terminal/instrument-auto.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { createExecFiles, type ExecFiles } from './exec-files.ts'
import { executorJudgings, type ExecutorJudgings } from './mount.ts'
import { createExecutorPass } from './pass.ts'
import type { ReplaceOutcome } from './replace.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **DEALS-1: a part fill closed at exactly zero net never lets a second order through** (D-1048, closing D-1036's M2 and
 * the gap D-1030 accepted). The guard keeps its deals read while the balance and the positions stand still; such a
 * fill changes neither, and the EA answers REMOVED from the order's state, never from the fill (D-718). Composed as
 * `server/live/mount.ts` composes it: the real guard (`createGuard`, its deals cache and judging, the connector faked),
 * the executor's judgings, `dealtOf` and `endsOf` as `mountExecutor` lends them (`executorJudgings`), the real pass,
 * routes, change of conditions and lapse pass; the EA played in a temp folder, never his MetaTrader folder (rule 18).
 *
 * The judging's deals and both its moments are the guard's own; its day figures are the sendable fixture day
 * (`test-facts.ts`), so S3–S6 never decide a case. Automatic recording is off, so the fill is judged by S7, the lapse
 * rule and the change of conditions alone — in his journal the recording would also take it onto a card once the fresh
 * read lands, a second protection this file does not lean on.
 *
 * Red-proofs, each against this file alone: today's code (the read's moment, the forced read and S7's instant all
 * reverted) — (1) wrote a second request file, (2) closed the filled plan, (3) sent again; the cache ignoring the ends —
 * (1), (3), (6)–(8) red; the stamp not lifted past the ends it followed — (7) red; `answering` taken out — (7)'s second
 * end red; S7 without the instant — (4) and (7) red; the read before kept no more on a failed forced read — (5) red.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock (UTC+3)
const BALANCE = 1_000_000
const TICKET = 385_816_903
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const WAIT = { pollMs: 10, maxMs: 2_000 }
const LAPSE_GRACE_MS = 16 * 60_000

// Two days back: an XAUUSD trade opened (the plan's exit cost reserves its commission) and closed flat.
const OPENED = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
const BEFORE: readonly Deal[] = [OPENED, deal({ entry: 'OUT', deal_type: 'SELL', position_id: OPENED.position_id, commission_minor: 100, broker_time_unix: NOON - 2 * 86_400 + 600 })]
/** A part fill of the pending order, closed again at exactly zero net — profit, commission and swap all 0. */
const ZERO_NET: readonly Deal[] = [
  deal({ entry: 'IN', order: TICKET, position_id: 386_000_001, volume_lots_hundredths: 2, broker_time_unix: NOON + 30 }),
  deal({ entry: 'OUT', deal_type: 'SELL', order: 385_816_950, position_id: 386_000_001, volume_lots_hundredths: 2, broker_time_unix: NOON + 40 }),
]

let temp: TempDb
let folder: string
let files: ExecFiles
let now: Date
let accountId: string
let planId: string
let deals: readonly Deal[]
let history: DealsReading | null // null: the read does not come back
let judgings: ExecutorJudgings
const readHistory = vi.fn(() => Promise.resolve<DealsReading>(history ?? { state: 'unreadable', detail: 'down' }))
const readSpecification = vi.fn(() => Promise.resolve({ state: 'absent' as const, reason: 'connector' as const }))
let guard: Guard

/** `mountExecutor`'s own composition (`executorJudgings`) — the day's figures aside, swapped for the sendable fixture day. */
const day = facts()
const onJudged = (one: JudgedDay): void => { judgings.onJudged({ ...one, facts: day, evaluation: evaluate(day, []) }) }
const dealtOf = (id: string) => judgings.dealtOf(id)

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-deals-after-end-'))
  files = createExecFiles({ folder, override: true })
  now = NOW
  judgings = executorJudgings(temp.db)
  readHistory.mockClear()
  readSpecification.mockClear()
  deals = BEFORE
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 }, INSTANT)
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT) // after: the defaults hold the switch too
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  fs.writeFileSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.02' }, '2026-10-12T12:00:00'))
  const beat = new Date(NOW.getTime() - 5_000)
  fs.utimesSync(path.join(folder, `heartbeat-${String(LOGIN)}.txt`), beat, beat)
  planId = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER).id
  guard = createGuard({
    db: temp.db, live: { readLive: () => Promise.resolve(LIVE) }, terminal: { readHistory }, stops: { readRecorderFiles: () => Promise.resolve(null) },
    now: () => now, newId: () => testId('alert'), deliver: () => 'never', instruments: createInstrumentAuto({ db: temp.db, terminal: { readSpecification } }),
    onJudged, endsOf: (id) => judgings.endsOf(id), dayGateOf: (id, at) => judgings.dayGateOf(id, at), report: (cause) => { throw cause },
  })
  setHistory()
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

/** MetaTrader holds no position and the same balance throughout: the fill closed flat. */
const LIVE: LiveReading = { state: 'present', snapshot: { account: { number: LOGIN, currency: 'USD', balance_minor: BALANCE, equity_minor: BALANCE }, positions: [] } }
function setHistory(state: 'present' | 'down' = 'present'): void {
  history = state === 'down' ? null : {
    state: 'present',
    snapshot: {
      ...DEALS, account: { ...DEALS.account, number: LOGIN, balance_minor: BALANCE }, deals: [...deals],
      deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [],
    },
  }
}

const deps = () => {
  let serial = 0
  return {
    db: temp.db, files, token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: (id: string) => judgings.judgedOf(id), now: () => now,
    randomBytes: () => { serial += 1; return Uint8Array.from([serial, 7, 2, 3, 4, 5, 6, 7]) }, quotes: NO_QUOTES, terminal: flatTerminal(LOGIN), replaceWait: WAIT,
  }
}
const app = () => new Hono().route('/api/executor', executorRoutes(deps()))
const json = (body: Record<string, string>) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const requests = (): string[] => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).sort()
const blank = { position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null } as const
const answer = (id: string, n: number, ack: Partial<Ack> & Pick<Ack, 'status'>): void => {
  fs.writeFileSync(path.join(folder, `ack-${String(LOGIN)}-${id}-${String(n)}.txt`), formatAck({ ...blank, order: null, id, at_broker: '2026-10-12T12:00:05', ...ack }))
}
const pass = (): void => { createExecutorPass({ ...deps(), report: (cause) => { throw cause } }).tick() }
const lapse = (at: Date): number => createLapsePass({ db: temp.db, newId: () => testId('closure'), dealtOf, report: (cause) => { throw cause } }).tick(at)
const later = (ms: number): void => { now = new Date(now.getTime() + ms) }
const send = () => app().request(`/api/executor/plans/${planId}/send`, json({}))
const preflight = () => app().request(`/api/executor/plans/${planId}/preflight`)
const s7Of = async (response: Response): Promise<string | undefined> =>
  ((await response.json()) as { verdict: { rows: { gate: string; reason: { key: string } }[] } }).verdict.rows.find((row) => row.gate === 'S7')?.reason.key

/** The guard reads the day, the plan is sent and placed (ticket 385816903). */
async function placed(): Promise<ExecutorOrder> {
  await guard.tick()
  const response = await send()
  expect(response.status, await response.clone().text()).toBe(201)
  const order = (await response.json()) as ExecutorOrder
  answer(order.id, 1, { status: 'PLACED', order: String(TICKET), type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
  pass()
  return getExecutorOrder(temp.db, order.id) ?? order
}

/** Two lots of it fill and close flat while the EA is off; then it answers REMOVED, and the pass writes the end. */
function filledFlatThenRemoved(order: ExecutorOrder): void {
  deals = [...BEFORE, ...ZERO_NET]
  setHistory()
  answer(order.id, 2, { status: 'REMOVED', order: String(TICKET) })
  pass()
  expect(getExecutorOrder(temp.db, order.id)?.status).toBe('REMOVED')
}

describe('a part fill closed at exactly zero net since the last read', () => {
  it('(1) S7: the plan is not sent again — the read the end forced names the fill', async () => {
    const order = await placed()
    later(5_000)
    await guard.tick() // a quiet tick: nothing changed, nothing read
    filledFlatThenRemoved(order)
    later(3) // the same loop tick: the passes, then the guard
    await guard.tick()
    later(2_000)
    const again = await send()
    expect(requests()).toHaveLength(1) // no second request file: no second order
    expect(again.status).toBe(409)
    expect(await s7Of(again)).toBe('plan-filled')
  })

  it('(2) the lapse rule never closes it as unfilled, fifteen minutes on or later', async () => {
    const order = await placed()
    filledFlatThenRemoved(order)
    later(3)
    await guard.tick()
    later(LAPSE_GRACE_MS)
    await guard.tick()
    expect(lapse(now)).toBe(0)
    expect(getClosure(temp.db, planId)).toBeNull()
  })

  it('(3) a change of its conditions cancels it and sends nothing again: `filled`', async () => {
    const order = await placed()
    later(1_000)
    deals = [...BEFORE, ...ZERO_NET] // filled flat before the press; the guard's read does not know it yet
    setHistory()
    const pending = app().request(`/api/executor/orders/${order.id}/replace`, json({ until: '15:00' }))
    await expect.poll(() => getExecutorOrder(temp.db, order.id)?.cancel_id ?? null).not.toBeNull()
    answer(order.id, 2, { status: 'REMOVED', order: String(TICKET) })
    pass()
    later(3)
    await guard.tick()
    const outcome = (await (await pending).json()) as ReplaceOutcome
    expect(outcome.outcome).toBe('filled')
    expect(requests()).toHaveLength(2) // the PLACE and the CANCEL — no second PLACE
  })
})

describe('until a read made after the end', () => {
  it('(4) S7 in the moment between the pass writing the end and the guard’s next read: the day is not read', async () => {
    const order = await placed()
    later(5_000)
    answer(order.id, 2, { status: 'REMOVED', order: String(TICKET) })
    pass()
    expect(await s7Of(await send())).toBe('no-facts')
    expect(requests()).toHaveLength(1)
  })

  it('(5) a forced read that fails: the day keeps the read before it, its readers get none — nothing is sent, and it is tried a minute on', async () => {
    const order = await placed()
    filledFlatThenRemoved(order)
    setHistory('down')
    later(3)
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    // The day's figures from the read before (the reviewer's m2) — and no read of after the end for S7 and the others.
    expect(judgings.judgedOf(accountId)).toMatchObject({ dealsAtMs: null, deals: BEFORE, atMs: now.getTime() })
    expect(await s7Of(await send())).toBe('no-facts')
    later(30_000)
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    setHistory()
    later(31_000)
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(3)
    expect(dealtOf(accountId)?.tickets.has(`ORDER:${String(TICKET)}`)).toBe(true)
  })

  it('(6) one read per end and none on a quiet tick — and a read with no new deal asks for no specification', async () => {
    const order = await placed()
    const specs = readSpecification.mock.calls.length
    for (const step of [5_000, 5_000]) { later(step); await guard.tick() }
    expect(readHistory).toHaveBeenCalledTimes(1)
    answer(order.id, 2, { status: 'EXPIRED', order: String(TICKET) })
    pass()
    later(3)
    await guard.tick()
    for (const step of [5_000, 5_000, 60_000]) { later(step); await guard.tick() }
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(readSpecification.mock.calls.length).toBe(specs)
  })

  it('(7) a clock that stands — the simulator’s minute: one read per end, stamped just after it; a second end of that minute is no read until its own', async () => {
    const first = await placed() // read at NOW, and PLACED at NOW: from here the clock stands, as the paused replay's does
    answer(first.id, 2, { status: 'REMOVED', order: String(TICKET) })
    pass()
    expect(await s7Of(await send())).toBe('no-facts') // before the read the end forces
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(judgings.judgedOf(accountId)?.dealsAtMs).toBe(NOW.getTime() + 1) // asked after the end, at the end's own minute
    const again = await send()
    expect(again.status, await again.clone().text()).toBe(201)
    const second = (await again.json()) as ExecutorOrder
    answer(second.id, 1, { status: 'PLACED', order: String(TICKET + 1), type: 'BUY_LIMIT', price: '4150.00', sl: '4140.00', tp: '4170.00', lots: '0.05' })
    pass()
    answer(second.id, 2, { status: 'EXPIRED', order: String(TICKET + 1) })
    pass()
    expect(await s7Of(await preflight())).toBe('no-facts') // the same minute: the first end's read is no read of this one
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(3)
    expect(await s7Of(await preflight())).toBe('resend')
    now = new Date(NOW.getTime() - 60_000) // a clock stepped back reads nothing more
    await guard.tick()
    // «روز بعد»: the lapse pass runs before the guard on the tick that jumps — the read followed both ends: it closes.
    now = new Date(NOW.getTime() + LAPSE_GRACE_MS)
    expect(lapse(now)).toBe(1)
    expect(getClosure(temp.db, planId)?.source).toBe('EXPIRED')
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(3)
  })

  it('(8) an end with nothing filled: sent again once the forced read lands', async () => {
    const order = await placed()
    later(5_000)
    answer(order.id, 2, { status: 'EXPIRED', order: String(TICKET) })
    pass()
    later(3)
    await guard.tick()
    later(2_000)
    expect((await send()).status).toBe(201)
    expect(requests()).toHaveLength(2)
  })
})
