import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { Deal, DealsReading, DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { LiveReading, LiveSnapshot } from '../../shared/schemas/live.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts } from '../repository/alert-events.ts'
import { listOffsets } from '../repository/broker-clock-offsets.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { Deliver } from './deliver.ts'
import { createGuard, RETRY_FAILED_READ_MS, type Guard } from './tick.ts'

/**
 * **One tick of the live guard, end to end against a real database** (5L-A): the two reads are faked, everything
 * between them and `alert_events` is real — the clock's stored history, the broker day, the split at its midnight,
 * the engine, the unique key.
 *
 * The afternoon, worked by hand. Broker +03:00 (measured by the read itself, from `DEALS`' real samples); Tehran
 * +03:30. Now is broker 14:00 on 2026-10-06 — his 14:30.
 *
 *   yesterday   a close of +50.00                           → closed P/L before today 50.00, its peak 50.00
 *   11:00       opened 385000001, commission −0.30
 *   12:00       closed it at −90.00, commission −0.70
 *   13:58       opened 386000001, commission −0.35, no stop — still open, floating −9.15
 *
 *   realized today = −0.30 − 90.00 − 0.70 − 0.35 = −91.35     balance = 10,000.00 + 50.00 − 91.35 = 9,958.65
 *   balance at day start = 9,958.65 + 91.35 = 10,050.00       daily limit 2% = 201.00, half of it 100.50
 *   day P/L = −91.35 − 9.15 = −100.50                         → R1 at 50%, exactly
 *   386000001 has been open 120 s with no stop                → R3, its second firing (60 s, then every 60 s)
 *
 * Red-proofs, each against this file alone: the deals read made on every tick; another login's deals accepted; a
 * failed read retried every tick, and never retried; the day split by the host's clock; an unbound login guarded;
 * the read's clock measurement not kept — each turned a case red. (The unique key itself is proved at the table, in
 * `migrate-live-guard`: here the engine already leaves out what fired, so dropping the key changes nothing.)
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

const HISTORY: DealsSnapshot = {
  ...DEALS,
  // Read beside the deals, under one lock: the balance these deals add up to — the snapshot's own.
  account: { ...DEALS.account, balance_minor: 995_865 },
  opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [],
  deals: [
    deal(341_000_001, 384_000_001, 'OUT', MIDNIGHT - 3_600, { profit_minor: 5_000 }),
    deal(342_000_001, 385_000_001, 'IN', MIDNIGHT + 11 * 3_600, { commission_minor: -30 }),
    deal(342_000_002, 385_000_001, 'OUT', MIDNIGHT + 12 * 3_600, { profit_minor: -9_000, commission_minor: -70 }),
    deal(342_000_003, 386_000_001, 'IN', BROKER_NOW - 120, { commission_minor: -35 }),
  ],
}

const LIVE: LiveSnapshot = {
  account: { number: LOGIN, currency: 'USD', balance_minor: 995_865, equity_minor: 994_950 },
  positions: [{
    ticket: 'POSITION:386000001', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 5, price_scale: 100,
    entry_scaled: 415_000, stop_scaled: null, target_scaled: null, profit_minor: -915, swap_minor: 0,
    opened_broker_time_unix: BROKER_NOW - 120,
  }],
}

let temp: TempDb
let accountId: string
let now: Date
let live: LiveReading
let history: DealsReading
const readHistory = vi.fn(() => Promise.resolve(history))

/** What the tick handed on to be delivered, tick by tick; the recorder is said to be answering. */
const deliver = vi.fn<Deliver>(() => 'answering')

const guardOn = (): Guard =>
  createGuard({ db: temp.db, live: { readLive: () => Promise.resolve(live) }, terminal: { readHistory }, now: () => now, newId: () => testId('alert'), deliver })

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, daily_loss_max_bp: 200, risk_pct_max_bp: 100 })).id
  now = NOW
  live = { state: 'present', snapshot: LIVE }
  history = { state: 'present', snapshot: HISTORY }
  readHistory.mockClear()
  deliver.mockClear()
})
afterEach(() => {
  temp.cleanup()
})

const stored = () =>
  listAllAlerts(temp.db)
    .map((alert) => Object.fromEntries(Object.entries(alert).filter(([column]) => column !== 'id')) as Omit<AlertEvent, 'id'>)
    .sort((a, b) => a.rule.localeCompare(b.rule))

describe('a tick', () => {
  it('stores each alert with the figures it was measured from, on the broker’s day and on his', async () => {
    const guard = guardOn()
    await guard.tick()
    const when = { account_id: accountId, broker_day: '2026-10-06', broker_time: '2026-10-06T14:00:00', day: '2026-10-06', occurred_at: '2026-10-06T14:30:00+03:30' }
    expect(stored()).toEqual([
      {
        ...when, rule: 'R1', level: 1, subject: '', step: 50,
        measured: { day_pnl_minor: -10_050, realized_minor: -9_135, floating_minor: -915, limit_minor: 20_100, balance_at_day_start_minor: 1_005_000 },
      },
      {
        ...when, rule: 'R3', level: 2, subject: 'POSITION:386000001', step: 1,
        measured: { symbol: 'XAUUSD', volume_lots_hundredths: 5, seconds_without_stop: 120 },
      },
    ])
    expect(guard.status()).toEqual({
      state: 'watching', account_id: accountId, login: LOGIN, at: '2026-10-06T14:30:00+03:30', broker_day: '2026-10-06',
      unavailable: [], unpriced: [], day_pnl_minor: -10_050, balance_at_day_start_minor: 1_005_000, reader: 'answering',
    })
  })

  /** 5L-A-2: what is delivered is what was stored — once. A restart re-derives the same alerts and hands on none. */
  it('hands each stored alert on to be delivered exactly once, and an empty hand on every tick after', async () => {
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    await guardOn().tick()
    const handed = deliver.mock.calls.map(([input]) => input.fired.map((alert) => alert.rule).sort())
    expect(handed).toEqual([['R1', 'R3'], [], []])
    expect(deliver.mock.calls[0]?.[0]).toMatchObject({ watched: { login: LOGIN, account: { id: accountId } }, now: NOW })
    expect(deliver.mock.calls[0]?.[0].fired.map((alert) => alert.id).sort()).toEqual(listAllAlerts(temp.db).map((alert) => alert.id).sort())
  })

  /** The review's SEVERE finding: with no terminal, or a login no account is bound to, what is still open must settle. */
  it('still settles the open pushes on a tick that finds no terminal, and one that finds an unbound login', async () => {
    live = { state: 'absent', reason: 'terminal' }
    const guard = guardOn()
    await guard.tick()
    live = { state: 'present', snapshot: { ...LIVE, account: { ...LIVE.account, number: 96_938 } } }
    await guard.tick()
    expect(deliver.mock.calls.map(([input]) => input)).toEqual([{ watched: null, fired: [], now: NOW }, { watched: null, fired: [], now: NOW }])
    expect(guard.status()).toEqual({ state: 'unbound', login: 96_938 })
  })

  it('goes on judging when the delivery throws, and says so', async () => {
    const reports: unknown[] = []
    deliver.mockImplementationOnce(() => { throw new Error('EBUSY') })
    const guard = createGuard({ db: temp.db, live: { readLive: () => Promise.resolve(live) }, terminal: { readHistory }, now: () => now, newId: () => testId('alert'), deliver, report: (cause) => void reports.push(cause) })
    await guard.tick()
    expect(reports).toHaveLength(1)
    expect(stored()).toHaveLength(2)
    expect(guard.status()).toMatchObject({ state: 'watching', reader: 'never' })
  })

  it('keeps the broker’s clock as its own deals read measured it', async () => {
    await guardOn().tick()
    expect(listOffsets(temp.db, accountId)).toMatchObject([{ login: LOGIN, broker_day: '2026-10-06', offset_minutes: 180 }])
  })

  /** A terminal that reconnects, and a journal restarted mid-day: the same facts, and nothing fires twice. */
  it('fires nothing twice — on the next tick, or after a restart', async () => {
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    await guardOn().tick()
    expect(stored().map((alert) => [alert.rule, alert.step])).toEqual([['R1', 50], ['R3', 1]])
  })

  it('repeats R3 a minute later, and stops once the stop is set', async () => {
    const guard = guardOn()
    await guard.tick()
    now = new Date(NOW.getTime() + 60_000)
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R3').map((alert) => alert.step)).toEqual([1, 2])

    now = new Date(NOW.getTime() + 120_000)
    live = { state: 'present', snapshot: { ...LIVE, positions: LIVE.positions.map((position) => ({ ...position, stop_scaled: 414_000 })) } }
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R3')).toHaveLength(2)
  })

  it('reads the deals once, and again only when the balance or the open positions change', async () => {
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    live = { state: 'present', snapshot: { ...LIVE, account: { ...LIVE.account, equity_minor: 994_000 } } }
    await guard.tick() // the equity moves on every quote: not a reason to read
    expect(readHistory).toHaveBeenCalledTimes(1)

    live = { state: 'present', snapshot: { ...LIVE, account: { ...LIVE.account, balance_minor: 990_000 } } }
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    live = { state: 'present', snapshot: { ...LIVE, account: { ...LIVE.account, balance_minor: 990_000 }, positions: [] } }
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(3)
  })

  /** A new broker day needs no read: yesterday's loss becomes history at the split, and R1 starts clean. */
  it('starts the next broker day clean without reading again', async () => {
    const guard = guardOn()
    await guard.tick()
    now = new Date(NOW.getTime() + 11 * 3_600_000) // broker 01:00 on 10-07
    live = { state: 'present', snapshot: { ...LIVE, positions: LIVE.positions.map((position) => ({ ...position, stop_scaled: 414_000 })) } }
    readHistory.mockClear()
    await guard.tick()
    expect(guard.status()).toMatchObject({ broker_day: '2026-10-07', day_pnl_minor: -915, balance_at_day_start_minor: 995_865 })
    expect(stored().filter((alert) => alert.broker_day === '2026-10-07')).toEqual([])
  })
})

describe('what the guard does not judge from', () => {
  it('says the connector, the terminal or the route is absent, and stores nothing', async () => {
    for (const reason of ['connector', 'terminal', 'route'] as const) {
      live = { state: 'absent', reason }
      const guard = guardOn()
      await guard.tick()
      expect(guard.status()).toEqual({ state: 'absent', reason })
    }
    live = { state: 'unreadable', detail: 'positions.0: nope' }
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toEqual({ state: 'unreadable' })
    expect(stored()).toEqual([])
    expect(readHistory).not.toHaveBeenCalled()
  })

  it('guards nothing when the terminal is on a login no journal account is linked to', async () => {
    live = { state: 'present', snapshot: { ...LIVE, account: { ...LIVE.account, number: 96_938 } } }
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toEqual({ state: 'unbound', login: 96_938 })
    expect(stored()).toEqual([])
  })

  it('says the clock is not measured when the deals cannot be read and no measurement is stored', async () => {
    history = { state: 'absent', reason: 'terminal' }
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toEqual({ state: 'clock' })
    expect(stored()).toEqual([])
  })

  /** A measurement stored earlier places the day; R3 needs no deals, and every rule that does says so. */
  it('still fires R3 without the deals, names the rules it could not judge, and waits a minute before reading again', async () => {
    await guardOn().tick() // stores the clock's measurement, and this run's two alerts
    temp.db.prepare('DELETE FROM alert_events').run()

    history = { state: 'absent', reason: 'connector' }
    readHistory.mockClear()
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    expect(stored().map((alert) => alert.rule)).toEqual(['R3'])
    expect(guard.status()).toMatchObject({ state: 'watching', unavailable: ['R1', 'R2', 'R4', 'R5', 'R8'], day_pnl_minor: null })
    expect(readHistory).toHaveBeenCalledTimes(1)

    now = new Date(NOW.getTime() + RETRY_FAILED_READ_MS)
    history = { state: 'present', snapshot: HISTORY }
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(guard.status()).toMatchObject({ unavailable: [] })
  })

  it('never takes another login’s deals for this account’s', async () => {
    await guardOn().tick()
    temp.db.prepare('DELETE FROM alert_events').run()
    history = { state: 'present', snapshot: { ...HISTORY, account: { ...HISTORY.account, number: 96_938 } } }
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({ state: 'watching', day_pnl_minor: null })
    expect(stored().map((alert) => alert.rule)).toEqual(['R3'])
  })

  /**
   * **He flattens two positions a second apart** (`data-integrity-reviewer`, SEVERE). The snapshot was taken before
   * the second close and the deals read — a second and a half long — after it. Judged together the close would count
   * twice: −9.15 still floating in the snapshot, and realized in the deals. The balances give it away: the deals'
   * account stands 9.50 lower than the snapshot's. Nothing is judged from the pair, and the next tick reads again.
   */
  it('sets aside a deals read that is newer than its snapshot, and reads again on the next tick', async () => {
    await guardOn().tick() // stores the clock's measurement
    temp.db.prepare('DELETE FROM alert_events').run()
    const closedSince = deal(342_000_004, 386_000_001, 'OUT', BROKER_NOW - 1, { profit_minor: -915, commission_minor: -35 })
    const after = { ...HISTORY, account: { ...HISTORY.account, balance_minor: 995_865 - 950 }, deals: [...HISTORY.deals, closedSince] }
    history = { state: 'present', snapshot: after }
    readHistory.mockClear()
    const guard = guardOn()
    await guard.tick()
    // R1 would have fired at 75% from −91.35 − 9.50 realized and −9.15 still floating; it must not.
    expect(stored().map((alert) => alert.rule)).toEqual(['R3'])
    expect(guard.status()).toMatchObject({ state: 'watching', day_pnl_minor: null, unavailable: ['R1', 'R2', 'R4', 'R5', 'R8'] })

    // The next tick's snapshot has caught up: flat, at the new balance. It reads at once, not a minute later.
    live = { state: 'present', snapshot: { account: { ...LIVE.account, balance_minor: 995_865 - 950, equity_minor: 995_865 - 950 }, positions: [] } }
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    // Day P/L: −91.35 − 9.50 = −100.85, counted once.
    expect(guard.status()).toMatchObject({ day_pnl_minor: -10_085, balance_at_day_start_minor: 1_005_000, unavailable: [] })
    expect(stored().filter((alert) => alert.rule === 'R1').map((alert) => alert.step)).toEqual([50])
  })

  it('judges by the thresholds he saved, and by nothing when he switches a rule off', async () => {
    saveGuardSettings(temp.db, accountId, { no_stop_seconds: null, revenge_minutes: 15, max_trades_per_day: 1, allowed_from_minute: null, allowed_to_minute: null, drawdown_max_bp: 300 }, INSTANT)
    await guardOn().tick()
    expect(stored().map((alert) => [alert.rule, alert.step])).toEqual([['R1', 50], ['R6', 2]])
  })
})
