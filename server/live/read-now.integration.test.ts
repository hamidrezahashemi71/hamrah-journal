import { Hono } from 'hono'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { DayGate } from '../../shared/live-guard/status.ts'
import type { Deal, DealsReading, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LiveReading, LiveSnapshot } from '../../shared/schemas/live.ts'
import { executorJudgings } from '../executor/mount.ts'
import { mountLive } from '../http/live-routes.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { ASK_GAP_TICKS, RETRY_FAILED_READ_MS } from './deals-cache.ts'
import type { EndsMark } from './judged-day.ts'
import { createGuard, type Guard } from './tick.ts'

/**
 * **«خواندن دوباره» — a REAL read of MetaTrader at the guard's next tick, and only one** (GUARD-READ-1 G1, D-1147; the plan's
 * §3.7 and data-integrity-reviewer's B1–B6; Q1 = A). The guard's real tick against a real database; MetaTrader is two
 * counting stubs — `/live` and the deals read — so every read the press costs is counted.
 *
 * His 2026-10-06 afternoon (the tick's own file): broker 14:00, one gold position open, the deals read once at the first
 * tick and then kept — nothing changes, so no tick reads again unless something asks.
 *
 * Red-proofs, this file alone: the ask never a reason to read; the ask taken AFTER the read's await (a press during a
 * read answered by it); `ask` raising a new count on every press; the ask bypassing the failed read's minute; a disconnected
 * read answering the ask; the hold blocking the ends' read; the route reading MetaTrader itself; the guard answering an
 * ask for an account it is not watching; a throwing day gate dropping the status. And G1's review: a failed read made for
 * the ask alone holding the next end's read a minute; its disagreement counted against the next end's read; forced reads on
 * two ticks in a row; a press after a read that answered none raising a second ask; a count said before any read landed;
 * the day gate read before this tick's judging.
 */
const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const LOGIN = 53_196_379
const MIDNIGHT = 1_791_244_800 // the broker's 2026-10-06 00:00, on its own clock
const BROKER_NOW = MIDNIGHT + 14 * 3_600
const NOW = new Date((BROKER_NOW - 3 * 3_600) * 1000)

const deal = (ticket: number, position_id: number, entry: Deal['entry'], atBroker: number, money: Partial<Deal> = {}): Deal => ({
  ticket: `DEAL:${String(ticket)}`, order: ticket, position_id, symbol: 'XAUUSD', deal_type: entry === 'IN' ? 'BUY' : 'SELL', entry,
  price_scale: 100, price_scaled: 415_000, volume_lots_hundredths: 5, commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0,
  broker_time_unix: atBroker, ...money,
})
const OPEN_IN = deal(342_000_003, 386_000_001, 'IN', BROKER_NOW - 120)
const HISTORY: DealsSnapshot = {
  ...DEALS, account: { ...DEALS.account, number: LOGIN, balance_minor: 1_000_000 },
  deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [], deals: [OPEN_IN],
}
const LIVE: LiveSnapshot = {
  account: { number: LOGIN, currency: 'USD', balance_minor: 1_000_000, equity_minor: 1_000_000 },
  positions: [{
    ticket: 'POSITION:386000001', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 5, price_scale: 100,
    entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: null, profit_minor: 0, swap_minor: 0, opened_broker_time_unix: BROKER_NOW - 120,
  }],
}
const present = (snapshot: DealsSnapshot): DealsReading => ({ state: 'present', snapshot })

let temp: TempDb
let accountId: string
let now: Date
let live: LiveReading
let history: DealsReading
let mark: EndsMark | null
let dayGate: () => DayGate | null
/** What happens inside the deals read, while it is on its way — a press, in one case. */
let during: () => void
const readLive = vi.fn(() => Promise.resolve(live))
const readHistory = vi.fn(() => {
  during()
  return Promise.resolve(history)
})
const reported: unknown[] = []

const guardOn = (more: Partial<Parameters<typeof createGuard>[0]> = {}): Guard => createGuard({
  db: temp.db, live: { readLive }, terminal: { readHistory }, stops: { readRecorderFiles: () => Promise.resolve([]) }, now: () => now,
  newId: () => testId('alert'), deliver: () => 'never', endsOf: () => mark, dayGateOf: () => dayGate(), report: (cause) => reported.push(cause), ...more,
})
const ABSENT: DealsReading = { state: 'absent', reason: 'connector' }
const later = (ms: number): void => { now = new Date(now.getTime() + ms) }
async function tickAt(guard: Guard, ms = 5_000): Promise<void> {
  later(ms)
  await guard.tick()
}
const watching = (guard: Guard) => {
  const status = guard.status()
  if (status.state !== 'watching') throw new Error(`not watching: ${status.state}`)
  return status
}

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, daily_loss_max_bp: 200, risk_pct_max_bp: 100, rr_min_hundredths: null })).id
  saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 }, INSTANT)
  now = NOW
  live = { state: 'present', snapshot: LIVE }
  history = present(HISTORY)
  mark = null
  dayGate = () => null
  during = () => undefined
  readLive.mockClear()
  readHistory.mockClear()
  reported.length = 0
})
afterEach(() => {
  temp.cleanup()
})

describe('his «خواندن دوباره»', () => {
  it('one press: ONE whole read at the next tick, and the status says it was read — then none again', async () => {
    const guard = guardOn()
    await guard.tick()
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(1)
    expect(watching(guard)).toMatchObject({ deals_asked: 0, deals_at: '2026-10-06T14:30:00+03:30' })
    expect(guard.ask(accountId)).toBe(1)
    expect(readHistory, 'the press reads nothing itself').toHaveBeenCalledTimes(1)
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(watching(guard)).toMatchObject({ deals_asked: 1, deals_at: '2026-10-06T14:30:10+03:30' })
    await tickAt(guard)
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(readLive, '/live, every tick, as before').toHaveBeenCalledTimes(5)
  })

  it('two presses before the next tick are one read; a press while a read is on its way waits for the next one', async () => {
    const guard = guardOn()
    await guard.tick()
    expect([guard.ask(accountId), guard.ask(accountId)]).toEqual([1, 1])
    let pressed: number | null = null
    during = () => { pressed = guard.ask(accountId) }
    await tickAt(guard)
    during = () => undefined
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(pressed, 'asked before this read was answered, after it was sent').toBe(2)
    expect(watching(guard).deals_asked, 'the read answers what was asked before it was sent').toBe(1)
    expect(guard.ask(accountId), 'and a press after it joins that ask').toBe(2)
    await tickAt(guard)
    expect(readHistory, 'not at the very next tick: no forced reads on two ticks in a row (B2)').toHaveBeenCalledTimes(2)
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(3)
    expect(watching(guard).deals_asked).toBe(2)
  })

  it('a key held down forces a read on no two ticks in a row — one read in two ticks, never one on each (B2)', async () => {
    expect(ASK_GAP_TICKS).toBe(2)
    const guard = guardOn()
    await guard.tick()
    for (let tick = 0; tick < 6; tick += 1) {
      guard.ask(accountId)
      guard.ask(accountId)
      await tickAt(guard)
    }
    expect(readHistory).toHaveBeenCalledTimes(1 + 3)
    expect(watching(guard).deals_asked).toBe(3)
  })

  it('a read that fails is tried again a minute on — not on every tick — and answers the press then', async () => {
    const guard = guardOn()
    await guard.tick()
    guard.ask(accountId)
    history = ABSENT
    await tickAt(guard)
    expect(guard.ask(accountId), 'a press after it joins the ask still waiting — never a second one').toBe(1)
    await tickAt(guard)
    await tickAt(guard, 20_000)
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(watching(guard).deals_asked).toBe(0)
    history = present(HISTORY)
    await tickAt(guard, RETRY_FAILED_READ_MS - 25_000)
    expect(readHistory).toHaveBeenCalledTimes(3)
    expect(watching(guard).deals_asked).toBe(1)
  })

  it('never bypasses the minute a failed read is left: a press while the day’s read has failed waits for that minute', async () => {
    recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-06', offset_minutes: 180, measured_at: '2026-10-06T13:00:00+03:30' })
    history = ABSENT
    const guard = guardOn()
    await guard.tick()
    guard.ask(accountId)
    await tickAt(guard)
    await tickAt(guard)
    await tickAt(guard, 20_000)
    expect(readHistory).toHaveBeenCalledTimes(1)
    history = present(HISTORY)
    await tickAt(guard, RETRY_FAILED_READ_MS - 30_000)
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(watching(guard).deals_asked).toBe(1)
  })

  it('a read made for his press alone that fails holds the press a minute — never the executor’s next end, read at once', async () => {
    const guard = guardOn()
    await guard.tick()
    guard.ask(accountId)
    history = ABSENT
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(2)
    history = present(HISTORY)
    mark = { count: 1, latestMs: now.getTime() - 1_000 }
    await tickAt(guard)
    expect(readHistory, 'the end read at once, as if he had not pressed').toHaveBeenCalledTimes(3)
    expect(watching(guard).deals_asked, 'and the press answered by that read').toBe(1)
  })

  it('read-agrees still refuses a disagreeing read: it answers no press, which then waits a minute — the next end counts its own', async () => {
    const guard = guardOn()
    await guard.tick()
    guard.ask(accountId)
    // The deals close the position the snapshot still holds, at no money: the balance agrees, the positions do not.
    history = present({ ...HISTORY, deals: [OPEN_IN, deal(342_000_004, 386_000_001, 'OUT', BROKER_NOW - 10)] })
    await tickAt(guard)
    expect(watching(guard).deals_asked).toBe(0)
    await tickAt(guard)
    await tickAt(guard)
    expect(readHistory, 'the press held a minute').toHaveBeenCalledTimes(2)
    // An executor order ends: its read disagrees too — read again once at the next tick, then left a minute, as with no press.
    mark = { count: 1, latestMs: now.getTime() - 1_000 }
    await tickAt(guard)
    await tickAt(guard)
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(4)
    expect(watching(guard).deals_asked).toBe(0)
  })

  it('says no count and no moment before a read has landed', async () => {
    // The broker's clock measured earlier today, so the guard watches though no deals read has landed in this run.
    recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-06', offset_minutes: 180, measured_at: '2026-10-06T13:00:00+03:30' })
    history = ABSENT
    const guard = guardOn()
    await guard.tick()
    expect(watching(guard)).toMatchObject({ deals_asked: null, deals_at: null })
  })

  it('a read of another login judges nothing and answers nothing', async () => {
    const guard = guardOn()
    await guard.tick()
    guard.ask(accountId)
    history = present({ ...HISTORY, account: { ...HISTORY.account, number: LOGIN + 1 } })
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(watching(guard)).toMatchObject({ deals_asked: 0, deals_at: '2026-10-06T14:30:00+03:30' })
  })

  it('a read reported disconnected answers no press and holds it a minute — never the executor’s ends', async () => {
    const guard = guardOn()
    await guard.tick()
    guard.ask(accountId)
    history = present({ ...HISTORY, connected: false })
    await tickAt(guard)
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(watching(guard).deals_asked).toBe(0)
    mark = { count: 1, latestMs: now.getTime() - 1_000 } // an executor order ended: read again at once, held or not
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(3)
    history = present(HISTORY)
    await tickAt(guard, RETRY_FAILED_READ_MS)
    expect(readHistory).toHaveBeenCalledTimes(4)
    expect(watching(guard).deals_asked).toBe(1)
  })

  it('EXEC-SENT-1’s due reads are as before: one read for each due moment, asked or not', async () => {
    const guard = guardOn()
    await guard.tick()
    mark = { count: 0, latestMs: 0, due: 1 }
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(2)
    guard.ask(accountId)
    mark = { count: 0, latestMs: 0, due: 2 }
    await tickAt(guard)
    expect(readHistory, 'one read answers the due moment and the press').toHaveBeenCalledTimes(3)
    expect(watching(guard).deals_asked).toBe(1)
    mark = { count: 0, latestMs: 0, due: 3 }
    await tickAt(guard)
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(4)
  })

  it('is answered only while the guard watches that account — and counts again from 0 in a new run of the journal', async () => {
    const guard = guardOn()
    expect(guard.ask(accountId), 'starting: nothing read yet').toBeNull()
    await guard.tick()
    expect(guard.ask('another-account')).toBeNull()
    expect(guard.ask(accountId)).toBe(1)
    await tickAt(guard)
    expect(watching(guard).deals_asked).toBe(1)
    const restarted = guardOn()
    await restarted.tick()
    expect(watching(restarted).deals_asked, 'a page still waiting on 1 stays «not read yet» until he presses again').toBe(0)
    expect(restarted.ask(accountId)).toBe(1)
    live = { state: 'absent', reason: 'terminal' }
    await tickAt(restarted)
    expect(restarted.ask(accountId), 'MetaTrader not answering: no read to ask for').toBeNull()
  })
})

describe('the route', () => {
  const routeOf = (readNow: (id: string) => number | null) => {
    const app = new Hono()
    mountLive(app, { db: temp.db, now: () => now, status: () => ({ state: 'off' }), readNow })
    return (id: string) => app.request(`/api/live/accounts/${id}/read-now`, { method: 'POST' })
  }

  it('raises the count and answers it, 202 — and reads nothing: MetaTrader is read at the next tick', async () => {
    const guard = guardOn()
    await guard.tick()
    const press = routeOf((id) => guard.ask(id))
    const answer = await press(accountId)
    expect(answer.status).toBe(202)
    expect(await answer.json()).toEqual({ asked: 1 })
    expect([readLive.mock.calls.length, readHistory.mock.calls.length]).toEqual([1, 1])
    await tickAt(guard)
    expect(readHistory).toHaveBeenCalledTimes(2)
  })

  it('refuses an account the guard is not watching, and a guard that is off (409); an unknown account is 404', async () => {
    const guard = guardOn()
    await guard.tick()
    const other = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN + 7, rr_min_hundredths: null })).id
    expect((await routeOf((id) => guard.ask(id))(other)).status).toBe(409)
    expect(await (await routeOf(() => null)(accountId)).json()).toEqual({ refused: 'not-watching' })
    expect((await routeOf((id) => guard.ask(id))('no-such-account')).status).toBe(404)
    expect(readHistory).toHaveBeenCalledTimes(1)
  })
})

describe('the day gate in the status', () => {
  it('is E-6’s reading as lent — and one that throws is reported, the status still stands without it', async () => {
    const guard = guardOn()
    dayGate = () => ({ rule: 'R29', mood: 'GREEDY' })
    await guard.tick()
    expect(watching(guard).day_gate).toEqual({ rule: 'R29', mood: 'GREEDY' })
    dayGate = () => { throw new Error('the ledger could not be read') }
    await tickAt(guard)
    expect(watching(guard)).not.toHaveProperty('day_gate')
    expect(watching(guard).at).toBe('2026-10-06T14:30:05+03:30')
    expect(reported.map(String)).toEqual(['Error: the ledger could not be read'])
  })

  it('is read after this tick’s judging: the executor’s own E-6 reading at the very first tick', async () => {
    saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0, max_trades_per_day: 1 }, INSTANT)
    const judgings = executorJudgings(temp.db)
    const guard = guardOn({ onJudged: judgings.onJudged, dayGateOf: judgings.dayGateOf })
    await guard.tick()
    expect(watching(guard).day_gate, 'one position opened today, his most one').toEqual({ rule: 'R6', n: 1, max: 1 })
  })
})
