import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import { clock as clockOf, LEVELS, syntheticDay } from '../../shared/edge-health/fixtures/synthetic-day.ts'
import { runEdge } from '../../shared/edge-health/run.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard } from '../repository/cards.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { listAllEdgeHealth } from '../repository/edge-health.ts'
import { listAllReconciliations } from '../repository/signal-reconciliations.ts'
import { listAllShadowOutcomes } from '../repository/signal-shadow-outcomes.ts'
import { addSignal } from '../repository/signals.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsReading, OhlcBarsSource } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createEdgeHealthPass } from './pass.ts'

/**
 * **SIG-C's weekly pass** (D-888) on 62 weekdays of hand-built bars to Friday 2026-10-30 — two UP days with a winning
 * setup, every other day a RANGE morning — served by a connector fake that answers what MetaTrader holds in each window.
 *
 * What the walk computes is `shared/edge-health/`'s (his files are its oracle); this holds what the pass adds: when it
 * runs (Saturday from 01:00, a weekday only before 09:30), once a week whatever it is asked, the 60 days of the history
 * and nothing after them, absent when the history is short or an answer refused, the taken signal reconciled — and off
 * in the simulator and with no guard.
 */
const LOGIN = 96_938
const OFFSET = 120 // FeneFX after the October clock change, UTC+2
const FRIDAY = '2026-10-30'
const SATURDAY = brokerMidnight('2026-10-31')
const UP_DAYS = ['2026-10-14', '2026-10-21']
const nowAt = (brokerUnix: number): Date => new Date((brokerUnix - OFFSET * 60) * 1000)
const at = (day: string, hhmm: string): number => clockOf(day, hhmm)

/** `count` weekdays ending on `last`, oldest first. */
function weekdays(last: string, count: number): string[] {
  const days: string[] = []
  for (let time = brokerMidnight(last); days.length < count; time -= DAY_SECONDS) {
    const weekday = new Date(time * 1000).getUTCDay()
    if (weekday !== 0 && weekday !== 6) days.unshift(brokerDayOfUnix(time))
  }
  return days
}
const barsOf = (days: readonly string[]): OhlcBar[] => days.flatMap((day) => syntheticDay(day, UP_DAYS.includes(day) ? 'UP' : 'FLAT', UP_DAYS.includes(day) ? [['10:30', 'win']] : []))
const HISTORY = barsOf(weekdays(FRIDAY, 62))
const WINDOW = weekdays(FRIDAY, 60)

let temp: TempDb
let accountId: string
let watched: Watched
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  watched = { accountId, login: LOGIN }
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: FRIDAY, offset_minutes: OFFSET, measured_at: INSTANT })
  addContextProposal(temp.db, { id: testId('proposal'), account_id: accountId, broker_day: FRIDAY, symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 0, move_atr_hundredths: 0, m5_bars: 102, computed_at: INSTANT })
})
afterEach(() => { temp.cleanup() })

function connector(bars: readonly OhlcBar[] = HISTORY, answer?: OhlcBarsReading, priceScale = 1000, refusing?: number) {
  const asked: (readonly [number, number])[] = []
  const source: OhlcBarsSource = {
    readOhlcBars: (symbol, from, to) => {
      asked.push([from, to])
      const served = bars.filter((bar) => bar.time >= from && bar.time <= to)
      // `refusing`: one window — the one holding that broker time — the connector does not answer.
      if (refusing !== undefined && refusing >= from && refusing <= to) return Promise.resolve<OhlcBarsReading>({ state: 'absent', reason: 'connector' })
      return Promise.resolve(answer ?? {
        state: 'present',
        snapshot: { symbol, timeframe: 'M1', price_scale: priceScale, bars: served.map((bar) => ({ time: bar.time, open_scaled: bar.open, high_scaled: bar.high, low_scaled: bar.low, close_scaled: bar.close })) },
      })
    },
  }
  return { source, asked }
}

const passOf = (source: OhlcBarsSource, sim = false) => createEdgeHealthPass({ db: temp.db, bars: source, newId: () => crypto.randomUUID(), sim })

describe('the week\'s run', () => {
  it('writes, from Saturday 01:00, the declared candidate over the 60 days before the Saturday — the walk\'s own figures', async () => {
    const { source, asked } = connector()
    await passOf(source).look(nowAt(SATURDAY + 3_700), watched)
    const expected = runEdge({ bars: HISTORY.filter((bar) => brokerDayOfUnix(bar.time) >= (WINDOW[0] ?? '')), instrument: { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 } })
    expect(listAllEdgeHealth(temp.db)).toMatchObject([{
      account_id: accountId, symbol: 'XAUUSD', period_from: WINDOW[0], period_to: FRIDAY, days: 60, trend_days: 2, trades: 2,
      sum_r_hundredths: expected.sum_r_hundredths, net_minor: expected.net_minor, max_dd_bp: 0, by_hour: expected.by_hour,
      start_balance_minor: 1_000_000, price_scale: 1000,
    }])
    expect(expected.trades).toHaveLength(2)
    // R4: nothing of the Saturday or after it was asked for.
    expect(asked.every(([, to]) => to < SATURDAY)).toBe(true)
  })

  it('writes it once a week — a later look, Sunday, Monday\'s catch-up window: nothing new', async () => {
    const pass = passOf(connector().source)
    await pass.look(nowAt(SATURDAY + 3_700), watched)
    await pass.look(nowAt(SATURDAY + 3 * 3_600), watched)
    await passOf(connector().source).look(nowAt(SATURDAY + DAY_SECONDS + 3_600), watched)
    await passOf(connector().source).look(nowAt(SATURDAY + 2 * DAY_SECONDS + 9 * 3_600), watched)
    expect(listAllEdgeHealth(temp.db)).toHaveLength(1)
  })

  it('is caught up on Monday before 09:30 — the Saturday\'s window, Monday\'s own bars never read — and not at 09:30', async () => {
    const monday = '2026-11-02'
    const withMonday = [...HISTORY, ...syntheticDay(monday, 'UP', [['10:30', 'win']]).filter((bar) => bar.time < at(monday, '09:29'))]
    await passOf(connector(withMonday).source).look(nowAt(at(monday, '09:30')), watched)
    expect(listAllEdgeHealth(temp.db)).toEqual([])
    await passOf(connector(withMonday).source).look(nowAt(at(monday, '09:29')), watched)
    expect(listAllEdgeHealth(temp.db)).toMatchObject([{ period_from: WINDOW[0], period_to: FRIDAY, trend_days: 2, trades: 2 }])
  })

  it.each([
    ['Saturday 00:30 — R4\'s hour', SATURDAY + 1_800],
    ['Friday 10:00 — his session', at(FRIDAY, '10:00')],
    ['Wednesday 23:00', at('2026-10-28', '23:00')],
  ])('does not run on %s', async (_, brokerNow) => {
    await passOf(connector().source).look(nowAt(brokerNow), watched)
    expect(listAllEdgeHealth(temp.db)).toEqual([])
  })
})

describe('missing history → absent, never guessed', () => {
  it.each([
    ['60 days of history: day 1 is not proved whole', connector(barsOf(weekdays(FRIDAY, 60))).source],
    ['the connector does not answer', connector(HISTORY, { state: 'absent', reason: 'connector' }).source],
    ['MetaTrader prices it at another scale', connector(HISTORY, undefined, 100).source],
    // 70 days, one week of them refused: never a window built around the hole.
    ['one week in the middle of a long history is refused', connector(barsOf(weekdays(FRIDAY, 70)), undefined, 1000, at('2026-10-07', '12:00')).source],
  ])('writes nothing when %s', async (_, source) => {
    await passOf(source).look(nowAt(SATURDAY + 3_700), watched)
    expect([listAllEdgeHealth(temp.db), listAllReconciliations(temp.db)]).toEqual([[], []])
  })

  it('writes nothing in the simulator, with no account watched, or with no SP2L series', async () => {
    await passOf(connector().source, true).look(nowAt(SATURDAY + 3_700), watched)
    await passOf(connector().source).look(nowAt(SATURDAY + 3_700), null)
    expect(listAllEdgeHealth(temp.db)).toEqual([])
    temp.db.prepare('DELETE FROM context_proposals').run()
    await passOf(connector().source).look(nowAt(SATURDAY + 3_700), watched)
    expect(listAllEdgeHealth(temp.db)).toEqual([])
  })
})

describe('the taken signal, reconciled', () => {
  const DAY = '2026-10-21'
  function taken(entry = '10:32:20', closed = true) {
    const signal = addSignal(temp.db, {
      id: crypto.randomUUID(), account_id: accountId, symbol: 'XAUUSD', signal_time: at(DAY, '10:30'), broker_day: DAY, side: 'LONG',
      e1_scaled: LEVELS.e1, sl_scaled: LEVELS.sl, tp_scaled: LEVELS.tp, atr_scaled: 1036, price_scale: 1000, broker_offset_minutes: 180,
      context_in_force: 'UP', news_blocked: 0, status: 'SHADOW', detected_at: INSTANT,
    })
    const trade = createCard(temp.db, makeTradeCard(accountId, {
      day: DAY, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 4_000_700, stop_price_scaled: LEVELS.sl, target_price_scaled: LEVELS.tp,
      volume_lots_hundredths: 20, mt5_broker_time: `${DAY}T${entry}`, mt5_ticket: 'DEAL:5001', mt5_position_ticket: 'POSITION:7001',
      ...(closed ? { mfe_price_scaled: 4_005_021, mae_price_scaled: 4_000_600, avg_exit_price_scaled: 4_004_900, excursion_timeframe: 'M1' as const } : {}),
    }), 'as-recorded')
    // Closed, or only part of it: a close is in, but its average exit is written only once the last one is (`excursion.ts`).
    createCard(temp.db, makeResultCard(accountId, { day: DAY, settles_card_id: trade.id, profit_minor: closed ? 8_400 : 4_200, mt5_ticket: 'DEAL:5002', mt5_broker_time: `${DAY}T10:40:00` }), 'as-recorded')
    return { signal, trade }
  }

  it('stores the backtest\'s fill and exit beside his, and the gap on the signal\'s 1R — once', async () => {
    const { trade } = taken()
    await passOf(connector().source).look(nowAt(SATURDAY + 3_700), watched)
    // His: (4.900 − 0.700) ÷ 2.186 = 1.92R, net 84.00. The walk's: E1 at 10:32, the target at 10:33 — 4.371 ÷ 2.186 = 2.00R,
    // and at his 0.20 lot 87.42 − 6.00 − 1.26 = 80.16.
    expect(listAllReconciliations(temp.db)).toMatchObject([{
      trade_card_id: trade.id, bt_outcome: 'TARGET', bt_fill_time: at(DAY, '10:32'), bt_fill_scaled: LEVELS.e1, bt_exit_time: at(DAY, '10:33'), bt_exit_scaled: LEVELS.tp,
      real_fill_time: at(DAY, '10:32') + 20, real_fill_scaled: 4_000_700, real_exit_time: at(DAY, '10:40'), real_exit_scaled: 4_004_900, volume_lots_hundredths: 20,
      real_r_hundredths: 192, bt_r_hundredths: 200, gap_r_hundredths: -8, real_net_minor: 8_400, bt_net_minor: 8_016, gap_minor: 384,
    }])
    temp.db.prepare('DELETE FROM edge_health').run() // a later week: the same signal is never reconciled twice
    await passOf(connector().source).look(nowAt(SATURDAY + 3_700), watched)
    expect(listAllReconciliations(temp.db)).toHaveLength(1)
  })

  it('keeps the week\'s run when one matched trade cannot be reconciled — its close stamped before its entry', async () => {
    const { trade } = taken()
    createCard(temp.db, makeResultCard(accountId, { day: DAY, settles_card_id: trade.id, profit_minor: 0, mt5_ticket: 'DEAL:5003', mt5_broker_time: `${DAY}T10:31:00` }), 'as-recorded')
    temp.db.prepare("UPDATE cards SET mt5_broker_time = ? WHERE settles_card_id = ? AND mt5_ticket = 'DEAL:5002'").run(`${DAY}T10:31:30`, trade.id)
    const reported: unknown[] = []
    await createEdgeHealthPass({ db: temp.db, bars: connector().source, newId: () => crypto.randomUUID(), sim: false, report: (cause) => reported.push(cause) }).look(nowAt(SATURDAY + 3_700), watched)
    expect([listAllEdgeHealth(temp.db).length, listAllReconciliations(temp.db)]).toEqual([1, []])
  })

  it.each([
    ['a trade filled at the sixth wait bar\'s close, outside the signal\'s E1 window', '10:38:00', true],
    ['a trade still partly open — it waits for a later week', '10:32:20', false],
  ])('reconciles nothing for %s', async (_, entry, closed) => {
    taken(entry, closed)
    await passOf(connector().source).look(nowAt(SATURDAY + 3_700), watched)
    expect([listAllEdgeHealth(temp.db).length, listAllReconciliations(temp.db)]).toEqual([1, []])
  })
})

describe('every shadow signal’s own walk (SIG-C-SHADOW, D-951)', () => {
  const signalOn = (day: string, context: 'UP' | 'RANGE', priceScale = 1000): string => {
    const id = crypto.randomUUID()
    addSignal(temp.db, {
      id, account_id: accountId, symbol: 'XAUUSD', signal_time: at(day, '10:30'), broker_day: day, side: 'LONG',
      e1_scaled: LEVELS.e1, sl_scaled: LEVELS.sl, tp_scaled: LEVELS.tp, atr_scaled: 1036, price_scale: priceScale, broker_offset_minutes: 180,
      context_in_force: context, news_blocked: 0, status: 'SHADOW', detected_at: INSTANT,
    })
    return id
  }

  it('says, and never walks, a signal kept at another price scale than the instrument’s', async () => {
    signalOn('2026-10-19', 'RANGE', 100)
    const reported: unknown[] = []
    await createEdgeHealthPass({ db: temp.db, bars: connector().source, newId: () => crypto.randomUUID(), sim: false, report: (cause) => reported.push(cause) }).look(nowAt(SATURDAY + 3_700), watched)
    expect([listAllShadowOutcomes(temp.db), listAllEdgeHealth(temp.db).length]).toEqual([[], 1])
    expect(reported.map((cause) => (cause as Error).message)).toEqual(['[edge-health] 1 signal(s) at another price scale than XAUUSD\'s were not walked'])
  })

  it('keeps each signal of the window once, any context, with no trade of his — and a day the read ends inside waits', async () => {
    // 10-19 is calm: filled at 10:32, open at 16:00, out at the next day's first open (P) — TIME, −0.650 at 0.45 lots.
    // 10-21's setup wins: the target and the add on 10:33 (shared/edge-health/shadow.test.ts works both figures by hand).
    // Friday's walk is still open when the read ends at 16:00: no row, until a week whose read holds Monday.
    const calmDay = signalOn('2026-10-19', 'RANGE')
    const winDay = signalOn('2026-10-21', 'UP')
    signalOn(FRIDAY, 'RANGE')
    const pass = passOf(connector().source)
    await pass.look(nowAt(SATURDAY + 3_700), watched)
    const kept = [
      { signal_id: calmDay, day_rule: 'TAKEN', bt_outcome: 'TIME', bt_fill_time: at('2026-10-19', '10:32'), bt_exit_time: at('2026-10-20', '01:00'), bt_exit_scaled: 4_000_000, bt_leg2_time: null, lots_hundredths: 45, lots2_hundredths: 0, bt_net_minor: -4_559, bt_r_hundredths: -46 },
      { signal_id: winDay, day_rule: 'TAKEN', bt_outcome: 'TARGET', bt_fill_time: at('2026-10-21', '10:32'), bt_exit_time: at('2026-10-21', '10:33'), bt_leg2_time: at('2026-10-21', '10:33'), lots_hundredths: 45, lots2_hundredths: 22, bt_net_minor: 22_044, bt_r_hundredths: 220 },
    ]
    expect(listAllShadowOutcomes(temp.db)).toMatchObject(kept.map((row) => ({ ...row, account_id: accountId, price_scale: 1000, start_balance_minor: 1_000_000 })))
    expect(listAllEdgeHealth(temp.db)).toHaveLength(1)

    temp.db.prepare('DELETE FROM edge_health').run() // a later look of a later week: nothing kept twice, nothing changed
    await passOf(connector().source).look(nowAt(SATURDAY + 3_700), watched)
    expect(listAllShadowOutcomes(temp.db)).toMatchObject(kept)
    expect(listAllShadowOutcomes(temp.db)).toHaveLength(2)
  })
})

describe('one M1 history read at a time beside the daily outcomes pass (SIG-HIST-1, D-1073)', () => {
  it('waits while the other pass reads, without spending its hour — and says when it reads', async () => {
    let other = true
    let seen = false
    const { source } = connector()
    const pass = createEdgeHealthPass({
      db: temp.db, sim: false, newId: () => crypto.randomUUID(), otherReading: () => other,
      bars: { readOhlcBars: (...args) => { seen = seen || pass.reading(); return source.readOhlcBars(...args) } },
    })
    await pass.look(nowAt(SATURDAY + 3_700), watched)
    expect(listAllEdgeHealth(temp.db)).toEqual([])
    other = false
    await pass.look(nowAt(SATURDAY + 3_760), watched)
    expect([listAllEdgeHealth(temp.db).length, seen, pass.reading()]).toEqual([1, true, false])
  })
})
