import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerStampIso } from '../../shared/broker-clock.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { readOctoberBars, readReferenceHits } from '../../shared/sp2l/fixtures/read-fixtures.ts'
import type { WholeCalendar } from '../live/calendar-source.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { createCard } from '../repository/cards.ts'
import { addDayContext } from '../repository/day-contexts.ts'
import { listSignalsOfDay } from '../repository/signals.ts'
import type { OhlcBarsReading, OhlcBarsSource } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createSignalPass, type Watched } from './pass.ts'

/**
 * **SIG-A's shadow pass on his October bars** (D-855, D-856) — 2026-10-09, an UP day at 09:30 by his `pyramid_run.py`,
 * served minute by minute by a connector fake that answers exactly what MetaTrader holds in each window asked for.
 *
 * What the pure detector does is `shared/sp2l/`'s; this holds what the pass adds: the windows (09:30, 10:32 … 15:13),
 * only closed minutes asked for, the context in force, the news flag, idempotency, catch-up, the reading line — and that
 * nothing is written but the two tables.
 */
const LOGIN = 96_938
const OFFSET = 180 // FeneFX in October, UTC+3
const DAY = '2026-10-09'
const DAY_START = Date.UTC(2026, 9, 9) / 1000
// 10-09's own bars: what MetaTrader holds for that broker day — every window the pass asks for lies inside it.
const october = readOctoberBars().filter((bar) => bar.time >= DAY_START && bar.time < DAY_START + 86_400)
const at = (hour: number, minute: number, second = 5): number => DAY_START + hour * 3600 + minute * 60 + second
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)
const instantAt = (brokerUnix: number): string => new Date((brokerUnix - OFFSET * 60) * 1000).toISOString()
const referenceOfTheDay = readReferenceHits().filter((hit) => hit.signal_t.startsWith(DAY))

let temp: TempDb
let accountId: string
let watched: Watched
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  // His FeneFX gold: three decimals, and the account's only instrument — the symbol the morning's rule reads.
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  temp.db.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol <> 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: INSTANT })
})
afterEach(() => { temp.cleanup() })

/** The broker's own clock at the look in progress, as MetaTrader keeps it — set by `lookAt`. */
const clock = { broker: 0 }

/**
 * The connector as MetaTrader answers it: the bars whose opening minute lies in the window, both ends inclusive — and
 * nothing the broker has not printed yet. **The bar of the minute the broker is in comes back still forming**: only its
 * opening tick so far. `skew` is the broker's clock against the one the journal derives from the host and its stored
 * offset — −10 is the host ten seconds ahead (`data-integrity-reviewer`'s SEVERE, D-859).
 */
function connector(bars: readonly OhlcBar[] = october, answer?: OhlcBarsReading, skew = 0) {
  const asked: (readonly [number, number])[] = []
  const source: OhlcBarsSource = {
    readOhlcBars: (symbol, from, to) => {
      asked.push([from, to])
      const real = clock.broker + skew
      const forming = real - (real % 60)
      const served = bars
        .filter((bar) => bar.time >= from && bar.time <= to && bar.time <= forming)
        .map((bar) => (bar.time === forming ? { ...bar, high: bar.open, low: bar.open, close: bar.open } : bar))
      return Promise.resolve(answer ?? {
        state: 'present',
        snapshot: {
          symbol, timeframe: 'M1', price_scale: 1000,
          bars: served.map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })),
        },
      })
    },
  }
  return { source, asked }
}

function passOf(source: OhlcBarsSource, calendar: WholeCalendar | null = null) {
  return createSignalPass({ db: temp.db, bars: source, calendar: { of: () => calendar }, newId: () => testId('row'), sim: false })
}

/** One look of the watched account at a broker time — the connector fake's clock moved to it first. */
async function lookAt(pass: ReturnType<typeof passOf>, brokerUnix: number): Promise<void> {
  clock.broker = brokerUnix
  await pass.look(nowAt(brokerUnix), watched)
}

async function runTheSession(pass: ReturnType<typeof passOf>, from = at(10, 30), to = at(15, 15)): Promise<void> {
  for (let broker = from; broker <= to; broker += 60) await lookAt(pass, broker)
}

const stored = () => listSignalsOfDay(temp.db, accountId, DAY)
const asReference = () => stored().map((signal) => `${brokerStampIso(signal.signal_time).replace('T', ' ')} ${signal.side}`)
const call = (context: 'UP' | 'DOWN' | 'RANGE', brokerUnix: number) => addDayContext(temp.db, { id: testId('call'), account_id: accountId, day: DAY, context, set_at: instantAt(brokerUnix), source: 'OWNER', note: '', symbol: 'XAUUSD' })

describe('the 09:30 proposal', () => {
  it('proposes 10-09 as UP from 09:30 broker, with his figures (0.77 · 11.9), and nothing a second before', async () => {
    const pass = passOf(connector().source)
    await lookAt(pass, at(9, 29, 59))
    expect(getContextProposal(temp.db, accountId, DAY)).toBeNull()
    await lookAt(pass, at(9, 30, 0))
    const proposal = getContextProposal(temp.db, accountId, DAY)
    // 101 M5 bars, 01:05 … 09:25 — what pandas' resample of the same file holds in the window.
    expect(proposal).toMatchObject({ label: 'UP', symbol: 'XAUUSD', m5_bars: 101 })
    if (proposal?.ratio_bp == null || proposal.move_atr_hundredths === null) throw new Error('an UP proposal carries both figures')
    expect(Math.abs(proposal.ratio_bp - 7700)).toBeLessThanOrEqual(51)
    expect(Math.abs(proposal.move_atr_hundredths - 1190)).toBeLessThanOrEqual(6)
    expect(pass.changedAt()).not.toBeNull()
  })

  it('reads from 01:00 through the minute now forming, once, and never again that day', async () => {
    const { source, asked } = connector()
    const pass = passOf(source)
    await lookAt(pass, at(9, 30))
    await lookAt(pass, at(9, 31))
    expect(asked).toEqual([[DAY_START + 3600, at(9, 30, 0)]])
  })

  it('waits for missing bars until 10:30, then stores «نامعلوم» with nothing proposed', async () => {
    const few = october.filter((bar) => bar.time >= at(8, 0, 0)) // the morning's bars from 08:00 only — 18 M5 bars by 09:30
    const pass = passOf(connector(few).source)
    await lookAt(pass, at(9, 31))
    await lookAt(pass, at(10, 29))
    expect(getContextProposal(temp.db, accountId, DAY)).toBeNull()
    await lookAt(pass, at(10, 30))
    expect(getContextProposal(temp.db, accountId, DAY)).toMatchObject({ label: 'UNKNOWN', ratio_bp: null, move_atr_hundredths: null, m5_bars: 18 })
  })

  it('stores nothing when the connector does not answer, tries the next minute, and says why', async () => {
    const down = passOf(connector(october, { state: 'absent', reason: 'connector' }).source)
    expect(down.reading(accountId)).toBe('IDLE')
    await lookAt(down, at(9, 31))
    expect(getContextProposal(temp.db, accountId, DAY)).toBeNull()
    expect(down.reading(accountId)).toBe('UNAVAILABLE')
    const old = passOf(connector(october, { state: 'absent', reason: 'old_connector' }).source)
    await lookAt(old, at(9, 31))
    expect(old.reading(accountId)).toBe('OLD_CONNECTOR')
  })
})

describe('the detector, minute by minute through 10-09', () => {
  it('keeps exactly his reference hits of the day — both sides, NONE, before he makes any call', async () => {
    await runTheSession(passOf(connector().source))
    expect(asReference()).toEqual(referenceOfTheDay.map((hit) => `${hit.signal_t} ${hit.side}`))
    expect(stored().every((signal) => signal.context_in_force === 'NONE' && signal.status === 'SHADOW')).toBe(true)
  })

  it('finds each hit in the minute its key bar closes — never before, and not later', async () => {
    await runTheSession(passOf(connector().source))
    for (const signal of stored()) {
      const completedMs = (signal.signal_time + 120 - OFFSET * 60) * 1000
      expect(Date.parse(signal.detected_at) - completedMs).toBeGreaterThanOrEqual(0)
      expect(Date.parse(signal.detected_at) - completedMs).toBeLessThan(60_000)
    }
  })

  it('asks from 09:00 through the minute now forming, and only from 10:32 to 15:13', async () => {
    const { source, asked } = connector()
    const pass = passOf(source)
    await getContextProposalFirst(pass)
    asked.length = 0
    for (const [hour, minute] of [[10, 31], [10, 32], [15, 13], [15, 14]] as const) await lookAt(pass, at(hour, minute))
    expect(asked).toEqual([[at(9, 0, 0), at(10, 32, 0)], [at(9, 0, 0), at(15, 13, 0)]])
  })

  it('catches a missed session up in one look, and the same bars met again write nothing', async () => {
    const pass = passOf(connector().source)
    await lookAt(pass, at(15, 13))
    expect(asReference()).toEqual(referenceOfTheDay.map((hit) => `${hit.signal_t} ${hit.side}`))
    const changed = pass.changedAt()
    await runTheSession(pass, at(10, 30), at(15, 12)) // every minute again, none of them the look that kept the rows
    expect(stored()).toHaveLength(referenceOfTheDay.length)
    expect(pass.changedAt()).toBe(changed)
  })

  it('keeps only the LONGs under an UP call made before the session — the context in force is his, at each hit', async () => {
    call('UP', at(9, 40))
    await runTheSession(passOf(connector().source))
    const longs = referenceOfTheDay.filter((hit) => hit.side === 'LONG')
    expect(longs.length).toBeGreaterThan(0)
    expect(asReference()).toEqual(longs.map((hit) => `${hit.signal_t} ${hit.side}`))
    expect(stored().every((signal) => signal.context_in_force === 'UP')).toBe(true)
  })

  /** DAY-SYMBOLS-1 (D-1223): the pass runs on gold; US30's down day neither drops gold's longs nor replaces gold's own call. */
  it('reads the calls of its own symbol alone: a later DOWN on US30 leaves gold’s UP in force', async () => {
    call('UP', at(9, 40))
    addDayContext(temp.db, { id: testId('call'), account_id: accountId, day: DAY, context: 'DOWN', set_at: instantAt(at(9, 45)), source: 'OWNER', note: '', symbol: 'US30' })
    await runTheSession(passOf(connector().source))
    const longs = referenceOfTheDay.filter((hit) => hit.side === 'LONG')
    expect(asReference()).toEqual(longs.map((hit) => `${hit.signal_t} ${hit.side}`))
    expect(stored().every((signal) => signal.context_in_force === 'UP')).toBe(true)
  })

  it('reads a re-check he adopted from its adoption on: the kept side and context_in_force follow it (UX-11 item 31, D-1053)', async () => {
    const adopted = at(11, 0)
    call('UP', at(9, 40))
    addDayContext(temp.db, { id: testId('call'), account_id: accountId, day: DAY, context: 'DOWN', set_at: instantAt(adopted), source: 'RECHECK', measured_at: instantAt(adopted), note: '', symbol: 'XAUUSD' })
    await runTheSession(passOf(connector().source))
    const rows = stored()
    expect(rows.some((signal) => signal.signal_time + 120 >= adopted)).toBe(true) // the day has hits on both sides of the adoption
    expect(rows.some((signal) => signal.signal_time + 120 < adopted)).toBe(true)
    for (const signal of rows) {
      const afterRecheck = signal.signal_time + 120 >= adopted
      expect(signal.context_in_force).toBe(afterRecheck ? 'DOWN' : 'UP')
      expect(signal.side).toBe(afterRecheck ? 'SHORT' : 'LONG')
    }
  })

  it('keeps both sides under RANGE, marked RANGE — and judges a hit by the call in force when it completed', async () => {
    call('RANGE', at(9, 40))
    call('DOWN', at(13, 0, 0))
    await runTheSession(passOf(connector().source))
    const rows = stored()
    expect(rows.length).toBeGreaterThan(0)
    for (const signal of rows) {
      const afterDown = signal.signal_time + 120 >= at(13, 0, 0)
      expect(signal.context_in_force).toBe(afterDown ? 'DOWN' : 'RANGE')
      if (afterDown) expect(signal.side).toBe('SHORT')
    }
  })

  it('writes no alert, ever — no alert_events row, on any kind of day', async () => {
    call('UP', at(9, 40))
    await runTheSession(passOf(connector().source), at(9, 30), at(15, 15))
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM alert_events').get()).toEqual({ n: 0 })
  })
})

describe('news within ±15 minutes of the moment a hit completes', () => {
  /** The session caught up in one look with no calendar: its first hit's moment, and every row stored with news unknown. */
  const catchUp = (calendar: WholeCalendar | null = null) => lookAt(passOf(connector().source, calendar), at(15, 13))
  const firstCompletion = async (): Promise<number> => {
    await catchUp()
    const [first] = stored()
    if (first === undefined) throw new Error('10-09 holds hits')
    return first.signal_time + 120
  }
  const calendarWith = (eventAt: number, currency = 'USD', range: readonly [number, number] = [DAY_START, DAY_START + 86_400]): WholeCalendar => ({
    written_unix: DAY_START, from_unix: range[0], to_unix: range[1],
    events: [{ value_id: '1', event_id: '2', at_unix: eventAt, currency, code: 'nfp', name: 'Nonfarm Payrolls', importance: 'HIGH' }],
  })

  it.each([
    ['a USD release 15 minutes after', 15 * 60, 'USD', 1],
    ['a USD release 16 minutes after', 16 * 60, 'USD', 0],
    ['a JPY release on the minute — not gold\'s currency', 0, 'JPY', 0],
  ])('is %s → %i', async (_, offset, currency, expected) => {
    const moment = await firstCompletion()
    temp.db.prepare('DELETE FROM signals').run()
    await catchUp(calendarWith(moment + offset, currency))
    expect(stored()[0]?.news_blocked).toBe(expected)
  })

  it('is unknown — never 0 — with no calendar, or one that does not cover the half hour', async () => {
    const moment = await firstCompletion()
    expect(stored()[0]?.news_blocked).toBeNull()
    temp.db.prepare('DELETE FROM signals').run()
    await catchUp(calendarWith(moment + 3600, 'USD', [moment - 600, DAY_START + 86_400]))
    expect(stored()[0]?.news_blocked).toBeNull()
  })
})

describe('R4 against a clock that is off — a bar is used only once a later one follows it (D-859)', () => {
  const levels = () => stored().map((signal) => [signal.signal_time, signal.side, signal.e1_scaled, signal.sl_scaled, signal.tp_scaled, signal.atr_scaled])

  it.each([['ten seconds ahead', -10], ['forty seconds behind', 40]])('keeps the same rows with the host %s of the broker', async (_, skew) => {
    await runTheSession(passOf(connector().source))
    const truth = levels()
    expect(truth.length).toBe(referenceOfTheDay.length)
    temp.db.prepare('DELETE FROM signals').run()
    await runTheSession(passOf(connector(october, undefined, skew).source))
    expect(levels()).toEqual(truth)
  })

  it('proposes nothing from a 09:29 bar still forming, and the true figures a minute later', async () => {
    await lookAt(passOf(connector().source), at(9, 30))
    const truth = getContextProposal(temp.db, accountId, DAY)
    temp.db.prepare('DELETE FROM context_proposals').run()
    const pass = passOf(connector(october, undefined, -10).source)
    await lookAt(pass, at(9, 30))
    expect(getContextProposal(temp.db, accountId, DAY)).toBeNull()
    await lookAt(pass, at(9, 31))
    const { label, ratio_bp, move_atr_hundredths, m5_bars } = getContextProposal(temp.db, accountId, DAY) ?? {}
    expect({ label, ratio_bp, move_atr_hundredths, m5_bars }).toEqual({ label: truth?.label, ratio_bp: truth?.ratio_bp, move_atr_hundredths: truth?.move_atr_hundredths, m5_bars: truth?.m5_bars })
  })
})

describe('one symbol a day, and a refused hit costs nothing else (D-859)', () => {
  const addUs30 = (): void => {
    temp.db.prepare(`INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
      SELECT account_id, 'US30', 10, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'`).run(accountId)
  }
  const tradeOn = (symbol: string, brokerUnix: number): void => {
    createCard(temp.db, makeTradeCard(accountId, { id: crypto.randomUUID(), symbol, day: DAY, occurred_at: instantAt(brokerUnix) }), { by: 'owner' })
  }

  it('keeps the day\'s symbol when the morning\'s rule would now choose otherwise — a second instrument appears', async () => {
    const pass = passOf(connector().source)
    await lookAt(pass, at(9, 30)) // the day's choice: XAUUSD, the only instrument
    addUs30()
    await runTheSession(pass, at(9, 31), at(15, 15))
    expect(getContextProposal(temp.db, accountId, DAY)?.symbol).toBe('XAUUSD')
    expect(asReference()).toEqual(referenceOfTheDay.map((hit) => `${hit.signal_t} ${hit.side}`))
  })

  it('chooses the symbol at 09:30, not at the day\'s first look — a gold trade written at 08:00 after a US30 one counts', async () => {
    addUs30()
    tradeOn('US30', at(0, 0, 0) - 3600) // yesterday's last card
    const pass = passOf(connector().source)
    await lookAt(pass, at(0, 1)) // the server ran all night: its first look of the day
    tradeOn('XAUUSD', at(8, 0, 0))
    await lookAt(pass, at(9, 30))
    expect(getContextProposal(temp.db, accountId, DAY)?.symbol).toBe('XAUUSD')
  })

  it('says a refused hit once and still keeps the day\'s later ones', async () => {
    // A flat 10:30 setup whose ATR is three ticks: TP rounds onto E1, which the row's rules refuse. A clean setup at 11:00.
    const B = 4_000_000
    const flat = (time: number, high = B): OhlcBar => ({ time, open: B, high, low: B, close: B })
    const calm = (time: number): OhlcBar => ({ time, open: B, high: B + 500, low: B - 500, close: B })
    const minuteAt = (hour: number, minute: number): number => at(hour, minute, 0)
    const bars: OhlcBar[] = []
    for (let minute = 0; minute <= 30; minute += 1) bars.push(flat(minuteAt(10, minute), minute === 18 ? B + 3 : B))
    bars.push({ time: minuteAt(10, 31), open: B, high: B + 5, low: B, close: B })
    for (let minute = 32; minute <= 59; minute += 1) bars.push(calm(minuteAt(10, minute)))
    bars.push({ time: minuteAt(11, 0), open: B + 100, high: B + 1500, low: B, close: B + 1000 })
    bars.push({ time: minuteAt(11, 1), open: B + 1100, high: B + 1200, low: B + 650, close: B + 1000 })
    for (let minute = 2; minute <= 10; minute += 1) bars.push(calm(minuteAt(11, minute)))
    const reports: unknown[] = []
    const pass = createSignalPass({ db: temp.db, bars: connector(bars).source, calendar: { of: () => null }, newId: () => crypto.randomUUID(), sim: false, report: (cause) => { reports.push(cause) } })
    await runTheSession(pass, at(10, 32), at(11, 5))
    expect(stored().map((signal) => [brokerStampIso(signal.signal_time), signal.side, signal.e1_scaled])).toEqual([['2026-10-09T11:00:00', 'LONG', B + 650]])
    expect(reports.map((cause) => (cause as Error).message)).toEqual([`[signals] a hit was refused and not kept: ${accountId}|XAUUSD|${String(minuteAt(10, 30))}`])
  })
})

describe('where it does not run', () => {
  it('reads nothing in the simulator, nor with no account watched', async () => {
    const { source, asked } = connector()
    await createSignalPass({ db: temp.db, bars: source, calendar: { of: () => null }, newId: () => testId('row'), sim: true }).look(nowAt(at(11, 0)), watched)
    await passOf(source).look(nowAt(at(11, 0)), null)
    expect(asked).toEqual([])
  })
})

async function getContextProposalFirst(pass: ReturnType<typeof passOf>): Promise<void> {
  await lookAt(pass, at(9, 30))
  expect(getContextProposal(temp.db, accountId, DAY)).not.toBeNull()
}
