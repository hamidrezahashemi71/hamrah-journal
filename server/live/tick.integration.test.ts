import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { Deal, DealsReading, DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { LiveReading, LiveSnapshot } from '../../shared/schemas/live.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import { createAccount } from '../repository/accounts.ts'
import { addDayContext } from '../repository/day-contexts.ts'
import { addDayMood } from '../repository/day-moods.ts'
import { listAllAlerts } from '../repository/alert-events.ts'
import { listOffsets } from '../repository/broker-clock-offsets.ts'
import { getDayWatch } from '../repository/day-watch.ts'
import { createCard } from '../repository/cards.ts'
import { listAllLegs, listAllLockDays } from '../repository/pyramid-facts.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { setRiskFrame } from '../repository/instrument-frames.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { Deliver } from './deliver.ts'
import { RETRY_FAILED_STOPS_MS, SETTLE_STOPS_MS } from './stop-moves.ts'
import { RETRY_FAILED_READ_MS } from './deals-cache.ts'
import { createGuard, type Guard } from './tick.ts'
import { NO_DAY_GATE, NO_ENDS } from './judged-day.ts'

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
 * 5L-B1, by his current rules (budget 2%, profit lock +2% keeping +1%, per trade 1%, all of 10,050.00):
 *   budget 201.00 · lock at +201.00, keeps +100.50 · per trade 100.50   → R15, the day's numbers, once
 *   the open position has no stop                                       → risk used unknown, so R9 is not judged; R3 is level 3
 *   no recorder file for this login                                     → R16 is not available on this account
 *
 * Red-proofs, each against this file alone: the deals read made on every tick; another login's deals accepted; a
 * failed read retried every tick, and never retried; the day split by the host's clock; an unbound login guarded;
 * the read's clock measurement not kept — each turned a case red. 5L-B1, six more: the recorder's files read on every
 * tick; not read again when a stop changes; another login's file taken for this account's recorder; a failed recorder
 * read never retried; the opening deals of held positions not handed to the split; the opening order's stop not handed
 * to the widenings — each turned a case red. (The unique key itself is proved at the table, in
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
  deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [],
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

/** The account's own minimum R:R — handed through to the sizing panel, and judged by no rule of the guard. */
const ACCOUNT_RR_MIN = 250

let temp: TempDb
let accountId: string
let now: Date
let live: LiveReading
let history: DealsReading
const readHistory = vi.fn(() => Promise.resolve(history))

/** The recorder's event files as the connector lists them; null is a read that did not come back. */
let recorderFiles: RecorderFileEntry[] | null
const readRecorderFiles = vi.fn(() => Promise.resolve(recorderFiles))

/**
 * **This file is the guard's judging.** Automatic recording (5L-B) is switched off for its account, so no case here
 * writes a card or asks for a reason, and the ended day's line (R18) is left out of what `stored()` reads — both have
 * their own file, `auto-record.integration.test.ts`, where the same tick runs with the switch on.
 */
const NOT_RECORDING = { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 as const }

/** His rules of before the budget: the ceiling and the profit lock off, so a case reads R1–R8 alone. */
const BUDGET_OFF = { ...NOT_RECORDING, budget_bp: null, lock_trigger_bp: null, lock_level_bp: null }

/** What the tick handed on to be delivered, tick by tick; the recorder is said to be answering. */
const deliver = vi.fn<Deliver>(() => 'answering')

const guardOn = (): Guard =>
  createGuard({ db: temp.db, endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE, live: { readLive: () => Promise.resolve(live) }, terminal: { readHistory }, stops: { readRecorderFiles }, now: () => now, newId: () => testId('alert'), deliver })

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, daily_loss_max_bp: 200, risk_pct_max_bp: 100, rr_min_hundredths: ACCOUNT_RR_MIN })).id
  saveGuardSettings(temp.db, accountId, NOT_RECORDING, INSTANT)
  // CTX-1: a range day from the broker's midnight, so R25 and R26 have nothing to say and each case reads its own rules.
  addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: '2026-10-06', context: 'RANGE', set_at: new Date((MIDNIGHT - 3 * 3_600) * 1000).toISOString(), source: 'OWNER', note: '', symbol: 'XAUUSD' })
  now = NOW
  live = { state: 'present', snapshot: LIVE }
  history = { state: 'present', snapshot: HISTORY }
  recorderFiles = []
  readHistory.mockClear()
  readRecorderFiles.mockClear()
  deliver.mockClear()
})
afterEach(() => {
  temp.cleanup()
})

const stored = () =>
  listAllAlerts(temp.db)
    .filter((alert) => alert.rule !== 'R18')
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
        measured: {
          day_pnl_minor: -10_050, realized_minor: -9_135, floating_minor: -915, limit_minor: 20_100, balance_at_day_start_minor: 1_005_000,
          deals_until_unix: BROKER_NOW - 120,
        },
      },
      {
        ...when, rule: 'R15', level: 2, subject: '', step: 0,
        measured: {
          budget_minor: 20_100, balance_at_day_start_minor: 1_005_000, halved_by_drawdown: 0, in_drawdown: 0,
          lock_trigger_minor: 20_100, lock_level_minor: 10_050, risk_per_trade_minor: 10_050,
        },
      },
      {
        ...when, rule: 'R3', level: 3, subject: 'POSITION:386000001', step: 1,
        measured: { symbol: 'XAUUSD', volume_lots_hundredths: 5, seconds_without_stop: 120 },
      },
    ])
    const unknown = { state: 'unknown', reason: 'no-stop' }
    expect(guard.status()).toEqual({
      state: 'watching', account_id: accountId, login: LOGIN, at: '2026-10-06T14:30:00+03:30', broker_day: '2026-10-06',
      unavailable: [], unpriced: [], scale_differs: [], no_recorder: ['R16'], day_pnl_minor: -10_050, balance_at_day_start_minor: 1_005_000, reader: 'answering', recorded_at: null, moves_at: null, writes: 0,
      // D-829: the day began with money in it, so it is judged from the balance it began with.
      day_basis: 'day-start',
      // 5L-D: no calendar file and no news pass on this guard, no price alert armed.
      calendar: 'none', price_unjudged: [],
      // GUARD-READ-1 (D-1147): no press yet — the first read landed answering count 0, at its own moment; no executor, no stop.
      deals_asked: 0, deals_at: '2026-10-06T14:30:00+03:30', day_gate: null,
      // CTX-1: no news pass, so w_news is «نامعلوم»; a 10,050 loss on a 1,005,000 peak is under R8's 3%.
      weights: { news_active: null, drawdown_active: false },
      budget: { budget_minor: 20_100, halved: false, used: unknown, lock: { state: 'waiting', trigger_minor: 20_100, level_minor: 10_050, secured: unknown } },
      // 5L-B2: the one open position is a pyramid's first leg, not at break-even — and not sized, while it has no stop.
      sizing: {
        per_trade_minor: 10_050, rr_min_hundredths: ACCOUNT_RR_MIN, max_adds: 2, lock_stops: null,
        pyramids: [{ symbol: 'XAUUSD', direction: 'LONG', legs: 1, at_risk: 1, at_risk_legs: [1], earlier: [null] }],
        // 5L-B: what the newest opening deal on the symbol paid — 0.35 for 0.05 lot — is what the panel's lots reserve.
        commissions: { XAUUSD: { paid_minor: 35, volume_lots_hundredths: 5 } },
        // SURVIVE-1: R32 is off and the account trades any setup.
        survival: null, allowed_setups: null,
        // RISK-FRAME-1 (D-1207): each instrument of the account, by its per-trade figure — no frame typed, so the account's 1 % —
        // and no day of its own, with no cap typed.
        symbols: [
          { symbol: 'US30', per_trade_minor: 10_050, day_cap_minor: null, day_loss_minor: null, open_risk_minor: null },
          { symbol: 'XAUUSD', per_trade_minor: 10_050, day_cap_minor: null, day_loss_minor: null, open_risk_minor: null },
        ],
      },
      // PROP-1: both prop limits are off on this account; the basis and the floating P/L are still measured.
      prop: { basis: 'balance_sod', basis_minor: 1_005_000, open_risk: null, floating: null, floating_minor: -915 },
      // PROP-2: both of the firm's ceilings are off on this account.
      prop_drawdown: { daily: null, total: null },
      // SURVIVE-1: his own 2 % (201.00) is the one limit; the position has no stop, so its worst case is «نامشخص» — the
      // day's 91.35 realized loss is what is certain.
      survive: { limits: [{ limit: 'own-daily', limit_minor: 20_100, worst_minor: null, floor_minor: 9_135, l2_pct: 75 }], unknown: 'no-stop', last_chance: false },
      // GREEN-2: no most trades set on this account, so the strip has no «معامله n از max».
      trades: null,
      // WAIT-1: the one position MetaTrader holds — the waiting list is not flat.
      open_positions: 1,
      // SIZE-CEIL-1 (D-1253): no frame typed for either symbol, so no ceiling is said; the read's one close is on no card here.
      ceilings: {
        day_losses: [], closes_without_card: 1, day_stop_at: null,
        symbols: ['US30', 'XAUUSD'].map((symbol) => ({ symbol, state: 'UNKNOWN', money_minor: null, bp: null, limit: null, no_plan: null, unknown: 'NO_FRAME', week_r_hundredths: null })),
      },
      // UX-13C commit 8a (D-1164): and its ticket, from the same read — what a #trade's live sign matches (display only).
      open_tickets: ['POSITION:386000001'],
    })
  })

  /** 5L-A-2: what is delivered is what was stored — once. A restart re-derives the same alerts and hands on none. */
  it('hands each stored alert on to be delivered exactly once, and an empty hand on every tick after', async () => {
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    await guardOn().tick()
    const handed = deliver.mock.calls.map(([input]) => input.fired.map((alert) => alert.rule).sort())
    expect(handed).toEqual([['R1', 'R15', 'R3'], [], []])
    expect(deliver.mock.calls[0]?.[0]).toMatchObject({ watched: { login: LOGIN, account: { id: accountId } }, now: NOW })
    // Every stored alert but the ended day's line (R18): that one is level 1, about yesterday, and handed to nobody.
    const today = listAllAlerts(temp.db).filter((alert) => alert.rule !== 'R18')
    expect(deliver.mock.calls[0]?.[0].fired.map((alert) => alert.id).sort()).toEqual(today.map((alert) => alert.id).sort())
  })

  /**
   * 5L-C: what the look over the chart pictures answers is stored like every alert — on the broker's day, once — and
   * the look is handed what has already fired, which is how a note it said is removed on the next tick (D-548).
   */
  it('stores the R21 the picture look answers, once, and hands that look the day’s alerts', async () => {
    const r21 = { rule: 'R21' as const, level: 1 as const, subject: 'DEAL:387001234', step: 5, measured: { symbol: 'XAUUSD', frame: 'M5', side: 'entry', reason: 'no-chart', error: 0, deal: 387_001_234 } }
    const looks: { login: number; fired: string[] }[] = []
    const shots = { look: ({ login, fired }: { login: number; fired: readonly { rule: string }[] }) => (looks.push({ login, fired: fired.map((alert) => alert.rule).sort() }), [r21]) }
    const guard = createGuard({ db: temp.db, endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE, live: { readLive: () => Promise.resolve(live) }, terminal: { readHistory }, stops: { readRecorderFiles }, now: () => now, newId: () => testId('alert'), deliver, shots })
    await guard.tick()
    await guard.tick()

    expect(stored().filter((alert) => alert.rule === 'R21')).toEqual([{
      account_id: accountId, broker_day: '2026-10-06', broker_time: '2026-10-06T14:00:00', day: '2026-10-06', occurred_at: '2026-10-06T14:30:00+03:30', ...r21,
    }])
    expect(looks.map((look) => look.login)).toEqual([LOGIN, LOGIN])
    expect(looks[1]?.fired).toContain('R21')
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
    const guard = createGuard({ db: temp.db, endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE, live: { readLive: () => Promise.resolve(live) }, terminal: { readHistory }, stops: { readRecorderFiles }, now: () => now, newId: () => testId('alert'), deliver, report: (cause) => void reports.push(cause) })
    await guard.tick()
    expect(reports).toHaveLength(1)
    expect(stored()).toHaveLength(3)
    expect(guard.status()).toMatchObject({ state: 'watching', reader: 'never' })
  })

  it('keeps the broker’s clock as its own deals read measured it — and counts each measuring read on its day (WATCH-1)', async () => {
    await guardOn().tick()
    expect(listOffsets(temp.db, accountId)).toMatchObject([{ login: LOGIN, broker_day: '2026-10-06', offset_minutes: 180 }])
    // A clock reading is not a look by SIG-A's pass: the row it makes names no read.
    expect(getDayWatch(temp.db, accountId, '2026-10-06')).toMatchObject({ clock_reads: 1, first_read_time: null, detector_minutes: 0 })
    await guardOn().tick() // a restart: its first tick reads the deals again, and measures again — the same offset, one more reading
    expect(getDayWatch(temp.db, accountId, '2026-10-06')?.clock_reads).toBe(2)
    expect(listOffsets(temp.db, accountId)).toHaveLength(1)
  })

  /** A terminal that reconnects, and a journal restarted mid-day: the same facts, and nothing fires twice. */
  it('fires nothing twice — on the next tick, or after a restart', async () => {
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    await guardOn().tick()
    expect(stored().map((alert) => [alert.rule, alert.step])).toEqual([['R1', 50], ['R15', 0], ['R3', 1]])
  })

  /**
   * **R20, from the journal's cards to a stored alert** (PLAN-1): two plans he wrote as either/or, each holding the
   * order that became a position, and both positions open. The rule is `scenario-rule.test.ts`'s and the query
   * `scenarios.integration.test.ts`'s; this holds that the tick hands the watched account's own groups to the judging.
   * Red-proof, against this file alone: with the tick handing over no groups, no R20 was stored.
   */
  it('stores R20 once when two either/or plans of the watched account each have a position open, and never for another account’s', async () => {
    const group = '5c3e0000-0000-4000-8000-000000000001'
    const second = LIVE.positions.map((position) => ({ ...position, ticket: 'POSITION:386000002', direction: 'SHORT' as const, stop_scaled: 416_000 }))
    live = { state: 'present', snapshot: { ...LIVE, positions: [...LIVE.positions, ...second] } }
    const planOn = (account: string, order: number): void => {
      createCard(temp.db, makeCardOfKind(account, CARD_KINDS.PLAN, { scenario_group_id: group, plan_source: 'PENDING_ORDER', mt5_ticket: `ORDER:${String(order)}` }), { by: 'owner' })
    }

    // The same two orders on ANOTHER account's plans: its groups are not this terminal's.
    const other = createAccount(temp.db, makeAccount({ name: 'Other', mt5_account_number: 96_938 })).id
    planOn(other, 386_000_001)
    planOn(other, 386_000_002)
    const guard = guardOn()
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R20')).toEqual([])

    planOn(accountId, 386_000_001)
    planOn(accountId, 386_000_002)
    now = new Date(NOW.getTime() + 5_000)
    await guard.tick()
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R20').map((alert) => [alert.level, alert.subject, alert.measured])).toEqual([
      [2, '386000001+386000002', { symbol: 'XAUUSD', alternatives: 2 }],
    ])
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
    // WAIT-1: flat now, and the status says so — the waiting list may count its quiet minutes from here.
    // UX-13C commit 8a (D-1164): flat names no ticket — an empty list, which a reader never takes for "closed".
    expect(guard.status()).toMatchObject({ state: 'watching', open_positions: 0, open_tickets: [] })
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
    // The new day says its own numbers once (R15), and nothing of yesterday's follows it over.
    expect(stored().filter((alert) => alert.broker_day === '2026-10-07').map((alert) => alert.rule)).toEqual(['R15'])
  })
})

/**
 * **R30's start equity, frozen in the table and read back after a restart** (PROP-2, D-674; `data-integrity-reviewer`
 * M2). The position opened at 13:58 is still open at the broker's midnight; the first read of 10-07 comes 20 s after it,
 * so its equity — 9,949.50 — is the day's start basis. A guard started again at 00:00:40 reads that row back from
 * `alert_events`, never the equity of its own first read: 9,640.00 then is 309.50 below the basis, 62.2 % of 5 %.
 */
describe('the prop firm’s daily drawdown across the broker’s midnight (PROP-2)', () => {
  it('freezes the first read’s equity once, and a restarted guard judges from it', async () => {
    saveGuardSettings(temp.db, accountId, { ...BUDGET_OFF, prop_daily_dd_max_bp: 500 }, INSTANT)
    await guardOn().tick()
    now = new Date(NOW.getTime() + 10 * 3_600_000 + 20_000) // broker 00:00:20 on 10-07
    await guardOn().tick()
    now = new Date(NOW.getTime() + 10 * 3_600_000 + 40_000)
    live = { state: 'present', snapshot: { ...LIVE, account: { ...LIVE.account, equity_minor: 964_000 } } }
    await guardOn().tick()

    const r30 = stored().filter((alert) => alert.rule === 'R30' && alert.broker_day === '2026-10-07').map(({ level, subject, step, measured }) => ({ level, subject, step, measured }))
    expect(r30.sort((a, b) => a.subject.localeCompare(b.subject))).toEqual([
      { level: 2, subject: '', step: 0, measured: { state: 'l2', used_minor: 30_950, limit_bp: 500, limit_minor: 49_748, base_minor: 994_950, basis: 'equity_sod', basis_from: 'first-read' } },
      { level: 1, subject: 'basis', step: 0, measured: { basis_minor: 994_950, seconds_after_midnight: 20 } },
    ].sort((a, b) => a.subject.localeCompare(b.subject)))
  })
})

describe('the daily risk budget and the recorder’s stops (5L-B1)', () => {
  /** The open position with its stop 10.00 below the entry: 0.05 lot × 10.00 × 100 = 50.00, and 0.35 to close it. */
  const stopped = (stop_scaled: number): LiveSnapshot => ({ ...LIVE, positions: LIVE.positions.map((position) => ({ ...position, stop_scaled })) })
  /** One line of the recorder's file of 10-06, `secondsAgo` before now on the broker's clock. */
  const line = (secondsAgo: number, sl: string): string => `v1,POSITION,${String((BROKER_NOW - secondsAgo) * 1000)},${String(LOGIN)},386000001,0,XAUUSD,${sl},0.00\r\n`
  const fileOf = (...lines: string[]): RecorderFileEntry[] => [{ name: `events-${String(LOGIN)}-20261006.csv`, text: `#hamrah-events v1\r\n${lines.join('')}` }]

  /**
   * FeneCup's shape (Addendum §12): no recorder file at all. The budget is the connector's own figures —
   *   realized loss 91.35 + open risk 50.00 + exit cost 0.35 = 141.70 used of 201.00;
   *   at its stop the day would stand at −91.35 − 50.00 − 0.35 = −141.70.
   */
  it('judges the budget from the connector alone on an account with no recorder, and says R16 is not available there', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({
      state: 'watching', unavailable: [], no_recorder: ['R16'],
      budget: {
        budget_minor: 20_100, halved: false, used: { state: 'known', open_risk_minor: 5_035, used_minor: 14_170 },
        lock: { state: 'waiting', trigger_minor: 20_100, level_minor: 10_050, secured: { state: 'known', secured_minor: -14_170 } },
      },
    })
    expect(stored().map((alert) => alert.rule)).toEqual(['R1', 'R15'])
  })

  /**
   * **A recorder that is answering and has written no event is there** (UX-5, D-493) — his FeneFX on 2026-10-12: the
   * EA attached, no stop moved yet, so no event file, and the day view said «بدون ثبت‌کننده». The heartbeat is the last
   * tick's, so the first tick still says it and the second does not.
   *
   * Red-proof, against this file alone: the tick's `stopsGivenHeartbeat` call removed — the first case went red.
   */
  it('stops saying R16 is unavailable once the heartbeat has been read as answering, with no event file at all', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({ no_recorder: ['R16'], reader: 'answering' })
    await guard.tick()
    expect(guard.status()).toMatchObject({ no_recorder: [], unavailable: [], reader: 'answering' })
    // Read, and nothing widened: no R16 alert was invented either.
    expect(stored().filter((alert) => alert.rule === 'R16')).toEqual([])
  })

  it.each(['silent', 'never'] as const)('goes on saying it while the heartbeat is %s', async (state) => {
    live = { state: 'present', snapshot: stopped(414_000) }
    deliver.mockReturnValueOnce(state).mockReturnValueOnce(state)
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    expect(guard.status()).toMatchObject({ no_recorder: ['R16'], reader: state })
  })

  /** The opening order carried 4145.00; the recorder then saw 4140.00 — further from price on a long. */
  it('fires R16 from the recorder’s own line, once — on the next tick and after a restart too', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    history = { state: 'present', snapshot: { ...HISTORY, opening_orders: [{ order: 342_000_003, stop_scaled: 414_500, target_scaled: null }] } }
    recorderFiles = fileOf(line(30, '4140.00'))
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    await guardOn().tick()
    expect(stored().filter((alert) => alert.rule === 'R16')).toMatchObject([{
      level: 3, subject: 'POSITION:386000001', step: 14 * 3_600 - 30, measured: { symbol: 'XAUUSD', price_scale: 100, from_scaled: 414_500, to_scaled: 414_000 },
    }])
    expect(guard.status()).toMatchObject({ no_recorder: [], unavailable: [] })
  })

  it('reads the recorder’s files once, and again only when a stop on an open position changes', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    recorderFiles = fileOf()
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    expect(readRecorderFiles).toHaveBeenCalledTimes(1)
    expect(readRecorderFiles).toHaveBeenCalledWith(LOGIN)

    recorderFiles = fileOf(line(1, '4135.00'))
    live = { state: 'present', snapshot: stopped(413_500) }
    await guard.tick()
    expect(readRecorderFiles).toHaveBeenCalledTimes(2)
  })

  /**
   * The reviewer's finding: the EA appends on the transaction and retries a failed append five seconds later, so the
   * tick that sees the new stop may read a file that does not hold its line yet. Kept as complete, that read would
   * hide the widening until he next moved a stop.
   */
  it('reads again on the next tick while the file does not yet hold the stop the terminal shows', async () => {
    history = { state: 'present', snapshot: { ...HISTORY, opening_orders: [{ order: 342_000_003, stop_scaled: 414_500, target_scaled: null }] } }
    live = { state: 'present', snapshot: stopped(414_500) }
    recorderFiles = fileOf(line(100, '4145.00'))
    const guard = guardOn()
    await guard.tick()
    live = { state: 'present', snapshot: stopped(414_000) } // he widens it; the line is not in the file yet
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R16')).toEqual([])
    recorderFiles = fileOf(line(100, '4145.00'), line(4, '4140.00'))
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R16')).toMatchObject([{ measured: { from_scaled: 414_500, to_scaled: 414_000 } }])
    expect(readRecorderFiles).toHaveBeenCalledTimes(3)
    await guard.tick() // the file says what the terminal says: settled, and not read again
    expect(readRecorderFiles).toHaveBeenCalledTimes(3)
  })

  it('stops re-reading a file that never catches up after a minute', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    recorderFiles = fileOf(line(100, '4145.00'))
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    expect(readRecorderFiles).toHaveBeenCalledTimes(2)
    now = new Date(NOW.getTime() + SETTLE_STOPS_MS)
    await guard.tick()
    expect(readRecorderFiles).toHaveBeenCalledTimes(2)
  })

  /** Today's file torn mid-line: the lost line may be the widening, so the day is "not read", never "nothing happened". */
  it('says R16 could not be judged when today’s file lost a line', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    recorderFiles = [{ name: `events-${String(LOGIN)}-20261006.csv`, text: `#hamrah-events v1\r\n${line(30, '4140.00')}v1,POSITION,17` }]
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({ unavailable: ['R16'], no_recorder: [] })
    recorderFiles = [{ name: `events-${String(LOGIN)}-20261006.csv`, unreadable: true }]
    await guardOn().tick()
    expect(stored().filter((alert) => alert.rule === 'R16')).toEqual([])
  })

  /**
   * Widened and then stopped out between two ticks: the position is gone from the terminal, and R16 still fires. The
   * stop-out is in the deals and the balance, as MetaTrader has them: 0.05 lot from 4150.00 to 4140.00 is −50.00, and
   * −0.35 commission — a read that opens a position the terminal no longer holds is not judged (HOTFIX-BASIS-1, D-1007).
   */
  it('fires R16 for a position that closed before the next tick saw it', async () => {
    const stoppedOut = deal(342_000_004, 386_000_001, 'OUT', BROKER_NOW - 1, { price_scaled: 414_000, profit_minor: -5_000, commission_minor: -35 })
    const balance_minor = 995_865 - 5_035
    history = { state: 'present', snapshot: {
      ...HISTORY, account: { ...HISTORY.account, balance_minor }, deals: [...HISTORY.deals, stoppedOut],
      opening_orders: [{ order: 342_000_003, stop_scaled: 414_500, target_scaled: null }],
    } }
    live = { state: 'present', snapshot: { account: { ...LIVE.account, balance_minor, equity_minor: balance_minor }, positions: [] } }
    recorderFiles = fileOf(line(30, '4140.00'))
    await guardOn().tick()
    expect(stored().filter((alert) => alert.rule === 'R16')).toMatchObject([{ subject: 'POSITION:386000001', measured: { from_scaled: 414_500, to_scaled: 414_000 } }])
  })

  it('says R16 could not be judged when the files were not read, and waits a minute before reading again', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    recorderFiles = null
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    expect(guard.status()).toMatchObject({ unavailable: ['R16'], no_recorder: [] })
    expect(readRecorderFiles).toHaveBeenCalledTimes(1)

    now = new Date(NOW.getTime() + RETRY_FAILED_STOPS_MS)
    recorderFiles = fileOf()
    await guard.tick()
    expect(readRecorderFiles).toHaveBeenCalledTimes(2)
    expect(guard.status()).toMatchObject({ unavailable: [] })
  })

  /**
   * The profit lock end to end: the floating profit lifts the day to +208.65 against a trigger of 201.00, so R13 fires
   * and records the newest deal it saw. Fifteen seconds later he opens another position: its deal is stamped after
   * that one, so R13b fires — read back from the stored row, which is the lock's whole memory.
   */
  it('locks the day from the stored alert, and flags a position opened after it', async () => {
    live = { state: 'present', snapshot: { ...stopped(414_000), account: { ...LIVE.account, equity_minor: LIVE.account.balance_minor + 30_000 } } }
    const guard = guardOn()
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R13')).toMatchObject([{ level: 3, measured: { day_pnl_minor: 20_865, trigger_minor: 20_100, deals_until_unix: BROKER_NOW - 120 } }])
    expect(guard.status()).toMatchObject({ budget: { lock: { state: 'active' } } })

    now = new Date(NOW.getTime() + 15_000)
    const added = { ...LIVE.positions[0], ticket: 'POSITION:387000001', stop_scaled: 414_000, opened_broker_time_unix: BROKER_NOW + 10 } as LiveSnapshot['positions'][number]
    live = { state: 'present', snapshot: { account: { ...LIVE.account, equity_minor: LIVE.account.balance_minor + 30_000 }, positions: [...stopped(414_000).positions, added] } }
    history = { state: 'present', snapshot: { ...HISTORY, deals: [...HISTORY.deals, deal(342_000_009, 387_000_001, 'IN', BROKER_NOW + 10)] } }
    await guardOn().tick() // a restart in between: the lock is the row, not anything in memory
    expect(stored().filter((alert) => alert.rule === 'R13b')).toMatchObject([{ level: 3, subject: 'POSITION:387000001' }])
    expect(stored().filter((alert) => alert.rule === 'R13')).toHaveLength(1)
  })

  /** Another login's file in the folder is not this account's recorder: it is still "none" here. */
  it('does not take another login’s event file for this account’s recorder', async () => {
    recorderFiles = [{ name: 'events-96938-20261006.csv', text: '#hamrah-events v1\r\n' }]
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({ no_recorder: ['R16'] })
  })

  /** A position held across the broker's midnight: its opening deal is yesterday's, and its exit cost is still read. */
  it('still knows the exit cost of a position opened before the broker’s midnight', async () => {
    const guard = guardOn()
    now = new Date(NOW.getTime() + 11 * 3_600_000) // broker 01:00 on 10-07
    live = { state: 'present', snapshot: stopped(414_000) }
    await guard.tick()
    // Day start 9,958.65; 2% = 199.17. Nothing realized today; 50.00 to the stop and 0.35 to close.
    expect(guard.status()).toMatchObject({ broker_day: '2026-10-07', budget: { budget_minor: 19_917, used: { state: 'known', open_risk_minor: 5_035, used_minor: 5_035 } } })
  })
})

/**
 * **Pyramids (5L-B2).** The open position with its stop 10.00 below: 50.00 to the stop and 0.35 to close.
 *
 *   used = 91.35 + 50.00 + 0.35 = 141.70 of 201.00            room now 59.30
 *   room before the leg: without its 50.00, its 0.35 to close and the 0.35 its opening paid, 91.00 is used (D-421)
 *                        201.00 − 91.00 = 110.00              allowed = min(100.50, 110.00 / 2 = 55.00) = 55.00
 *
 * Red-proofs, each against this file alone (four): the recorded legs not handed back to the engine; only today's
 * legs handed back, so one held across the broker's midnight is sized again; the lock day's peak overwritten by a
 * lower reading; a lock day written from another rule's alert — each turned a case red. (That a leg's row is never
 * rewritten, and a lock day's trigger never, is proved at the repository, in `guard-restore.integration.test.ts`.)
 */
describe('pyramids: what the guard writes down as it sees it (5L-B2)', () => {
  const stopped = (stop_scaled: number, equity_minor = LIVE.account.equity_minor): LiveSnapshot =>
    ({ account: { ...LIVE.account, equity_minor }, positions: LIVE.positions.map((position) => ({ ...position, stop_scaled })) })
  const LEG = {
    account_id: '', position_id: 386_000_001, broker_day: '2026-10-06', pyramid_id: 'DEAL:342000003', leg_index: 1,
    room_before_minor: 11_000, allowed_risk_minor: 5_500, risk_minor: 5_000, broker_time: '2026-10-06T14:00:00', occurred_at: '2026-10-06T14:30:00+03:30',
    // SURVIVE-1 (0046): 91.35 lost + 50.00 to the stop, under 75 % of his own 201.00 — and kept when the day's loss grows.
    survive_state: 'yes',
  }

  it('sizes a leg once, at the first tick its risk is known — and never again, on the next tick or after a restart', async () => {
    const guard = guardOn()
    await guard.tick() // no stop yet: the risk used is unknown, and nothing is sized
    expect(listAllLegs(temp.db)).toEqual([])

    live = { state: 'present', snapshot: stopped(414_000) }
    await guard.tick()
    expect(listAllLegs(temp.db)).toEqual([{ ...LEG, account_id: accountId }])

    // The stop is moved to the entry: the room is now another, and the leg keeps the room it was sized in.
    live = { state: 'present', snapshot: stopped(415_000) }
    now = new Date(NOW.getTime() + 5_000)
    await guard.tick()
    await guardOn().tick()
    expect(listAllLegs(temp.db)).toEqual([{ ...LEG, account_id: accountId }])
  })

  it('says on its status what the next leg stands on: the pyramid, its legs at risk, and each leg’s recorded size', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    const guard = guardOn()
    await guard.tick()
    const pyramid = { symbol: 'XAUUSD', direction: 'LONG', legs: 1, at_risk: 1, at_risk_legs: [1], earlier: [{ allowed_risk_minor: 5_500, room_before_minor: 11_000 }] }
    expect(guard.status()).toMatchObject({ state: 'watching', sizing: { per_trade_minor: 10_050, rr_min_hundredths: ACCOUNT_RR_MIN, max_adds: 2, lock_stops: null, pyramids: [pyramid] } })
    // After a restart the row, not anything in memory, is what the next leg stands on; at break-even nothing is at risk.
    live = { state: 'present', snapshot: stopped(415_000) }
    const restarted = guardOn()
    await restarted.tick()
    expect(restarted.status()).toMatchObject({ sizing: { pyramids: [{ ...pyramid, at_risk: 0, at_risk_legs: [] }] } })
  })

  /**
   * After the leg is sized, a short is opened and closed for −20.00: the day's loss grows and the room shrinks to
   * 39.30. Sized again now, the leg would read 90.00 before it and 45.00 allowed — the row says what it was.
   */
  it('keeps the room a leg was sized in when the day’s loss grows afterwards, across a restart', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    await guardOn().tick()

    const lost = [deal(342_000_010, 387_000_001, 'IN', BROKER_NOW - 60, { deal_type: 'SELL' }), deal(342_000_011, 387_000_001, 'OUT', BROKER_NOW - 30, { deal_type: 'BUY', profit_minor: -2_000 })]
    const account = { ...LIVE.account, balance_minor: 993_865, equity_minor: 992_950 }
    history = { state: 'present', snapshot: { ...HISTORY, account: { ...HISTORY.account, balance_minor: 993_865 }, deals: [...HISTORY.deals, ...lost] } }
    live = { state: 'present', snapshot: { account, positions: stopped(414_000).positions } }
    const restarted = guardOn()
    await restarted.tick()

    expect(restarted.status()).toMatchObject({
      budget: { used: { state: 'known', used_minor: 16_170 } },
      sizing: { pyramids: [{ legs: 1, earlier: [{ allowed_risk_minor: 5_500, room_before_minor: 11_000 }] }] },
    })
    expect(listAllLegs(temp.db)).toEqual([{ ...LEG, account_id: accountId }])
  })

  /** Broker 01:00 on 10-07: nothing realized today, so sized now the leg would read 199.17 before it. It is yesterday's row. */
  it('still knows a leg held across the broker’s midnight by the row of the day it was sized', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    const guard = guardOn()
    await guard.tick()
    now = new Date(NOW.getTime() + 11 * 3_600_000)
    await guard.tick()
    expect(guard.status()).toMatchObject({ broker_day: '2026-10-07', sizing: { pyramids: [{ legs: 1, earlier: [{ allowed_risk_minor: 5_500, room_before_minor: 11_000 }] }] } })
    expect(listAllLegs(temp.db)).toEqual([{ ...LEG, account_id: accountId }])
  })

  /** A 30.00 stop on 0.05 lot is 150.00 against an allowed 55.00, and one step at that stop is 30.00. */
  it('stores a leg over its formula with its alert, together', async () => {
    live = { state: 'present', snapshot: stopped(412_000) }
    await guardOn().tick()
    expect(stored().filter((alert) => alert.rule === 'R11')).toMatchObject([{
      level: 2, subject: 'POSITION:386000001',
      measured: { leg_index: 1, risk_minor: 15_000, allowed_risk_minor: 5_500, step_risk_minor: 3_000, room_before_minor: 11_000, budget_minor: 20_100 },
    }])
    expect(listAllLegs(temp.db)).toMatchObject([{ position_id: 386_000_001, risk_minor: 15_000, allowed_risk_minor: 5_500 }])
    await guardOn().tick()
    expect(stored().filter((alert) => alert.rule === 'R11')).toHaveLength(1)
  })

  /**
   * H-PYR-1b. The equity stands 300.00 over the balance: day P/L = −91.35 + 300.00 = +208.65 ≥ 201.00, so the lock
   * begins. It then runs to +258.65 and falls back to +158.65: the peak stays, the last figure follows.
   * The stop that keeps 100.50 today: 100.50 + 91.35 lost + 0.35 to close = 192.20 on 0.05 lot → 38.44 above the entry.
   */
  it('keeps a locked day’s trigger, its peak and its last figure, and says which stop would secure the lock', async () => {
    const at = (equityOverBalance: number, secondsLater: number): void => {
      live = { state: 'present', snapshot: stopped(414_000, LIVE.account.balance_minor + equityOverBalance) }
      now = new Date(NOW.getTime() + secondsLater * 1000)
    }
    const guard = guardOn()
    at(30_000, 0)
    await guard.tick()
    const day = { account_id: accountId, broker_day: '2026-10-06', trigger_day_pnl_minor: 20_865 }
    expect(listAllLockDays(temp.db)).toEqual([{ ...day, peak_day_pnl_minor: 20_865, peak_broker_time: '2026-10-06T14:00:00', last_day_pnl_minor: 20_865, last_broker_time: '2026-10-06T14:00:00' }])
    expect(guard.status()).toMatchObject({ sizing: { lock_stops: [{ ticket: 'POSITION:386000001', symbol: 'XAUUSD', price_scale: 100, stop_scaled: 418_844 }] } })

    at(35_000, 5)
    await guard.tick()
    at(25_000, 10)
    await guardOn().tick() // a restart in between: the row is the memory
    expect(listAllLockDays(temp.db)).toEqual([{ ...day, peak_day_pnl_minor: 25_865, peak_broker_time: '2026-10-06T14:00:05', last_day_pnl_minor: 15_865, last_broker_time: '2026-10-06T14:00:10' }])
  })

  it('writes no lock day on a day the lock never began', async () => {
    live = { state: 'present', snapshot: stopped(414_000) }
    await guardOn().tick()
    expect(listAllLockDays(temp.db)).toEqual([])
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

  /**
   * **A fresh account with no deal is judged** (WRAP-3-LIVE item 4, D-764; found in SIM-1): the connector sampled the
   * clock only from returned deals, so this tick stopped at `clock` and judged nothing — R29 and R4 among the rules —
   * until the first fill. The read now names the newest card's symbol, and with no deal that symbol is sampled.
   */
  it('judges a fresh account with no deal, its clock measured from its newest card’s symbol', async () => {
    createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, { day: '2026-10-06', symbol: 'XAUUSD' }), { by: 'owner' })
    const empty = { ...HISTORY, deals: [], account: { ...HISTORY.account, balance_minor: 1_000_000 } }
    const named = vi.fn((_from: number, _to: number, _signal?: AbortSignal, clockSymbol?: string | null) => Promise.resolve<DealsReading>({
      state: 'present',
      // What the connector does: the named symbol sampled when no deal gives one; with no name, nothing measured.
      snapshot: clockSymbol === 'XAUUSD' ? empty : { ...empty, clock: { samples: [], recheck: null } },
    }))
    live = { state: 'present', snapshot: { account: { ...LIVE.account, balance_minor: 1_000_000, equity_minor: 1_000_000 }, positions: [] } }
    const guard = createGuard({ db: temp.db, endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE, live: { readLive: () => Promise.resolve(live) }, terminal: { readHistory: named }, stops: { readRecorderFiles }, now: () => now, newId: () => testId('alert'), deliver })
    await guard.tick()
    expect(named.mock.calls[0]?.[3]).toBe('XAUUSD')
    expect(guard.status()).toMatchObject({ state: 'watching', unavailable: [] })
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
    expect(guard.status()).toMatchObject({ state: 'watching', unavailable: ['R1', 'R2', 'R4', 'R5', 'R8', 'R9', 'R10', 'R11', 'R12', 'R13', 'R13a', 'R13b', 'R15', 'R25', 'R26'], day_pnl_minor: null, budget: null })
    expect(readHistory).toHaveBeenCalledTimes(1)

    now = new Date(NOW.getTime() + RETRY_FAILED_READ_MS)
    history = { state: 'present', snapshot: HISTORY }
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    expect(guard.status()).toMatchObject({ unavailable: [] })
  })

  /** D-518: one deal the connector refused is a day whose money cannot be added up — the rules say so, as for no read. */
  it('judges nothing from a history holding a deal the connector refused, and names the rules it could not judge', async () => {
    await guardOn().tick()
    temp.db.prepare('DELETE FROM alert_events').run()

    const refusal = { ticket: 'DEAL:342000002', symbol: 'XAUUSD', position_id: 385_000_001, broker_time_unix: MIDNIGHT + 12 * 3_600, detail: 'volume 0.015 lots is not a whole hundredth of a lot' }
    history = { state: 'present', snapshot: { ...HISTORY, deals: HISTORY.deals.filter((one) => one.position_id !== 385_000_001), deals_refused: [refusal] } }
    const guard = guardOn()
    await guard.tick()
    expect(stored().map((alert) => alert.rule)).toEqual(['R3'])
    expect(guard.status()).toMatchObject({ state: 'watching', unavailable: ['R1', 'R2', 'R4', 'R5', 'R8', 'R9', 'R10', 'R11', 'R12', 'R13', 'R13a', 'R13b', 'R15', 'R25', 'R26'], day_pnl_minor: null, budget: null })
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
    expect(guard.status()).toMatchObject({ state: 'watching', day_pnl_minor: null, unavailable: ['R1', 'R2', 'R4', 'R5', 'R8', 'R9', 'R10', 'R11', 'R12', 'R13', 'R13a', 'R13b', 'R15', 'R25', 'R26'] })

    // The next tick's snapshot has caught up: flat, at the new balance. It reads at once, not a minute later.
    live = { state: 'present', snapshot: { account: { ...LIVE.account, balance_minor: 995_865 - 950, equity_minor: 995_865 - 950 }, positions: [] } }
    await guard.tick()
    expect(readHistory).toHaveBeenCalledTimes(2)
    // Day P/L: −91.35 − 9.50 = −100.85, counted once.
    expect(guard.status()).toMatchObject({ day_pnl_minor: -10_085, balance_at_day_start_minor: 1_005_000, unavailable: [] })
    expect(stored().filter((alert) => alert.rule === 'R1').map((alert) => alert.step)).toEqual([50])
  })

  /**
   * **The watched account's instruments are its OWN** (INSTR-1, migration 0027; `tick.ts`:
   * `listInstruments(deps.db, account.id)`). A second broker's shape — XAUUSD at three decimals, synthetic prices: the
   * open 0.05 lot from 4150.000 with its stop at 4140.000 is 10,000 points at a scale of 1000:
   *   10,000 × 5 × 10000 / (1000 × 100) = 5,000 minor = 50.00, and 0.35 to close it → 50.35 open,
   *   91.35 realized + 50.35 = 141.70 used of 201.00 — the two-decimal case's figures, at another scale.
   *
   * Red-proof, run against this file alone: with `listInstruments` made to answer the LAST-created account's rows
   * whatever account is asked (a temporary mock in this file — `tick.ts` itself was not edited), the first case read
   * `unpriced: ['XAUUSD']` and the second `unpriced: []`. The true red is the main session's, at that line of `tick.ts`.
   */
  describe('on an account whose broker quotes XAUUSD to three decimals (INSTR-1)', () => {
    const THREE: LiveSnapshot = { ...LIVE, positions: LIVE.positions.map((position) => ({ ...position, price_scale: 1000, entry_scaled: 4_150_000, stop_scaled: 4_140_000 })) }
    const scaleOf = (id: string): unknown => temp.db.prepare("SELECT price_scale FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'").get(id)
    /** The fixture database gave every account XAUUSD at 100; this one is its broker's, at 1000. Raw: no code moves a figure. */
    const quoteThreeDecimals = (id: string): void => {
      expect(temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(id).changes).toBe(1)
    }

    it('prices its open position by its own scale-1000 definition, with another account’s scale-100 row in the same journal', async () => {
      const alpari = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 53_080_421 })).id
      quoteThreeDecimals(accountId)
      expect([scaleOf(accountId), scaleOf(alpari)]).toEqual([{ price_scale: 1000 }, { price_scale: 100 }])
      live = { state: 'present', snapshot: THREE }

      const guard = guardOn()
      await guard.tick()

      expect(guard.status()).toMatchObject({
        state: 'watching', account_id: accountId, unavailable: [], unpriced: [], scale_differs: [],
        budget: {
          budget_minor: 20_100, halved: false, used: { state: 'known', open_risk_minor: 5_035, used_minor: 14_170 },
          lock: { state: 'waiting', trigger_minor: 20_100, level_minor: 10_050, secured: { state: 'known', secured_minor: -14_170 } },
        },
      })
    })

    /** The mirror: the OTHER account is the one at 1000. Its row must not price the watched account's position. */
    it('does not borrow another account’s scale-1000 row: the position is unpriced, and the status says the scale differs', async () => {
      const fenefx = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
      quoteThreeDecimals(fenefx)
      expect([scaleOf(accountId), scaleOf(fenefx)]).toEqual([{ price_scale: 100 }, { price_scale: 1000 }])
      live = { state: 'present', snapshot: THREE }

      const guard = guardOn()
      await guard.tick()

      expect(guard.status()).toMatchObject({
        state: 'watching', account_id: accountId, unpriced: ['XAUUSD'], scale_differs: ['XAUUSD'],
        budget: { used: { state: 'unknown', reason: 'unpriced' } },
      })
    })

    it('names a symbol the watched account does not define as unpriced, with no scale said to differ', async () => {
      temp.db.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
      live = { state: 'present', snapshot: THREE }

      const guard = guardOn()
      await guard.tick()

      expect(guard.status()).toMatchObject({ state: 'watching', unpriced: ['XAUUSD'], scale_differs: [], budget: { used: { state: 'unknown', reason: 'unpriced' } } })
    })
  })

  it('judges by the thresholds he saved, and by nothing when he switches a rule off', async () => {
    saveGuardSettings(temp.db, accountId, { ...BUDGET_OFF, no_stop_seconds: null, revenge_minutes: 15, max_trades_per_day: 1, allowed_from_minute: null, allowed_to_minute: null, drawdown_max_bp: 300 }, INSTANT)
    await guardOn().tick()
    expect(stored().map((alert) => [alert.rule, alert.step])).toEqual([['R1', 50], ['R6', 2]])
  })

  /** GREEN-2: the tick reads the day's moods (R29, Q1) and says the day's trades against his most (Q2, the strip's line). */
  it('fires R29 once on a mood of his day’s end, and counts the day’s trades against his most', async () => {
    saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, max_trades_per_day: 3 }, INSTANT)
    addDayMood(temp.db, { id: testId('calm'), account_id: accountId, broker_day: '2026-10-06', at: '2026-10-06T07:00:00.000Z', mood: 'CALM', note: null })
    addDayMood(temp.db, { id: testId('greedy'), account_id: accountId, broker_day: '2026-10-06', at: '2026-10-06T08:00:00.000Z', mood: 'GREEDY', note: null })
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    expect(stored().filter((alert) => alert.rule === 'R29').map((alert) => [alert.level, alert.measured])).toEqual([[3, { mood: 'GREEDY', mood_at: '2026-10-06T08:00:00.000Z' }]])
    expect(guard.status()).toMatchObject({ state: 'watching', trades: { n: 2, max: 3 } })
  })

  /**
   * RISK-FRAME-1 (D-1207): the tick reads his frame off the instrument row, and R33 is stored once, the symbol its subject.
   * The day's XAUUSD deals realized −91.35 (the IN commissions included) against a cap of 0.50 % of 10,050.00 = 50.25; the
   * open position's floating −9.15 is not in it.
   */
  it('fires R33 once when a symbol’s realized loss reaches the day cap he typed for it — not on the next tick, nor after a restart', async () => {
    expect(setRiskFrame(temp.db, accountId, 'XAUUSD', { risk_per_trade_bp: null, day_loss_max_bp: 50 })).not.toBeNull()
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    await guardOn().tick()
    expect(stored().filter((alert) => alert.rule === 'R33').map((alert) => [alert.level, alert.subject, alert.step, alert.measured])).toEqual([
      [2, 'XAUUSD', 0, { symbol: 'XAUUSD', loss_minor: 9_135, cap_minor: 5_025, cap_bp: 50, balance_at_day_start_minor: 1_005_000 }],
    ])
    expect(guard.status()).toMatchObject({ sizing: { symbols: [{ symbol: 'US30', day_cap_minor: null }, { symbol: 'XAUUSD', day_cap_minor: 5_025, day_loss_minor: 9_135, open_risk_minor: null }] } })
  })

  /**
   * DAY-SYMBOLS-1 (D-1221): the day's calls reach the rules with their symbols. A US500 long of 0.10 at 4150.00, its stop at
   * 4140.00, priced as gold is: the base is 1 % of 10,050.00 = 100.50 over 10.00 → 0.10 lot, against the day × 0.50 → 0.05.
   * Gold's call is down from midnight, so before the symbols this fill was R25's; now the index has no call, and that is R26's.
   */
  it('judges a US500 fill by US500’s own calls: gold’s down day fires R26 on it, never R25 — and its own down day fires R25', async () => {
    temp.db.prepare(`INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
      SELECT account_id, 'US500', price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'`).run(accountId)
    const midnight = new Date((MIDNIGHT - 3 * 3_600) * 1000).toISOString()
    const down = (symbol: string) => addDayContext(temp.db, { id: testId('ctx'), account_id: accountId, day: '2026-10-06', context: 'DOWN', set_at: midnight, source: 'OWNER', note: '', symbol })
    const [openGold] = LIVE.positions
    if (openGold === undefined) throw new Error('the fixture holds one position')
    live = { state: 'present', snapshot: { ...LIVE, positions: [{ ...openGold, symbol: 'US500', volume_lots_hundredths: 10, stop_scaled: 414_000 }] } }
    history = {
      state: 'present',
      snapshot: { ...HISTORY, deals: HISTORY.deals.map((one) => (one.position_id === 386_000_001 ? { ...one, symbol: 'US500', volume_lots_hundredths: 10 } : one)) },
    }
    const ofTheDay = () => stored().filter((alert) => alert.rule === 'R25' || alert.rule === 'R26').map((alert) => [alert.rule, alert.subject, alert.measured])
    down('XAUUSD')

    await guardOn().tick()
    expect(ofTheDay()).toEqual([['R26', 'POSITION:386000001', { symbol: 'US500', direction: 'LONG' }]])

    // Written back to midnight only to reach R25 in one test: the route stamps its own moment, so one fill never earns both live.
    down('US500')
    await guardOn().tick()
    expect(ofTheDay()).toMatchObject([
      ['R25', 'POSITION:386000001', { symbol: 'US500', direction: 'LONG', context: 'DOWN', volume_lots_hundredths: 10, allowed_lots_hundredths: 5 }],
      ['R26', 'POSITION:386000001', { symbol: 'US500' }],
    ])
  })
})
