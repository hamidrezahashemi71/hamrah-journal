import { describe, expect, it } from 'vitest'

import { evaluate, GUARD_RULES } from './evaluate.ts'
import { RECORDING_RULE_IDS, RULE_IDS } from './facts.ts'
import { secondsToMinuteOfDay } from './r14-before-day-end.ts'
import { linesMatchStops, stopWidenings } from './stop-widenings.ts'
import { DAY_START, deal, facts, firedFrom, NOON, position } from './test-facts.ts'

/**
 * **R9, R13 / R13a / R13b, R14, R15, R16 and R3's level** (5L-B1; Addendum B v0.3 §5 and the part-1 cases of §9), on
 * the addendum's own account: 100,000.00 at broker-day start, budget 2% = 2,000.00, profit lock at +2,000.00 keeping
 * +1,000.00, XAUUSD at 100.00 per 1.00 of price per lot. The figures behind each alert are `budget.test.ts`'s.
 *
 * Red-proofs, each run against this file alone (twenty): R9 at `>=`; R9 with nothing open; R9 twice for the same legs;
 * R13 not latched; R13 at `>`; R13a on every tick; R13a with the level secured; R13a before the lock; R13b for a
 * position opened before the lock; R14 reading a minute already past as today's; R14 a step twice; R14 with nothing
 * open; R15 at the broker's midnight with hours set; R15 twice; R16 for a tightened stop; R16 for yesterday's line;
 * R16 for another login's line; R16 silently skipped with no recorder; R16 twice; R3 at level 3 with no budget —
 * each turned a case below red.
 */
const SOD = 10_000_000
const ADDENDUM = { budget_bp: 200, lock_trigger_bp: 200, lock_level_bp: 100 }
type More = Parameters<typeof facts>[0]

/** A leg and its opening deal of today, so its exit cost is known (and nothing: no commission). */
const leg = (number: number, at: Parameters<typeof position>[0] = {}, openedAt = NOON - 600) => ({
  position: position({ ticket: `POSITION:${String(number)}`, opened_broker_time_unix: openedAt, ...at }),
  opening: deal({ entry: 'IN', position_id: number, volume_lots_hundredths: at.volume_lots_hundredths ?? 5, broker_time_unix: openedAt }),
})

const seen = (legs: readonly ReturnType<typeof leg>[], more: More = {}) => facts({
  sod_minor: SOD, positions: legs.map((one) => one.position), ...more,
  deals: [...legs.map((one) => one.opening), ...(more.deals ?? [])],
  settings: { ...ADDENDUM, ...more.settings },
})

const alertsOf = (rule: string, given: ReturnType<typeof facts>, fired = firedFrom([])) =>
  evaluate(given, fired).alerts.filter((alert) => alert.rule === rule)

/** 1.00 lot at 4150.00: each 1.00 of stop distance is 100.00. */
const lot = (number: number, stop_scaled: number | null, at: Parameters<typeof position>[0] = {}) =>
  leg(number, { volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled, ...at })

describe('R9 — the risk used against the daily risk budget', () => {
  it('is silent at exactly the budget: two legs of 1,000.00 are 2,000.00', () => {
    expect(alertsOf('R9', seen([lot(1, 414_000), lot(2, 414_000)]))).toEqual([])
  })

  it('fires level 3 one cent over: 2,000.00 of open risk and a 0.01 commission already lost', () => {
    const paid = deal({ entry: 'IN', position_id: 9, commission_minor: -1 })
    const closed = deal({ entry: 'OUT', position_id: 9 })
    expect(alertsOf('R9', seen([lot(1, 414_000), lot(2, 414_000)], { deals: [paid, closed] }))).toEqual([{
      rule: 'R9', level: 3, subject: '1+2', step: 0,
      measured: { budget_minor: 200_000, used_minor: 200_001, realized_loss_minor: 1, open_risk_minor: 200_000, positions: 2, halved_by_drawdown: 0 },
    }])
  })

  /** Leg 1 stopped out at −1,000.00; a new 1.00 lot with a 10.50 stop is 1,050.00: 2,050.00 used of 2,000.00. */
  it('counts a realized loss with what is open', () => {
    const lost = [deal({ entry: 'IN', position_id: 8, volume_lots_hundredths: 100 }), deal({ entry: 'OUT', position_id: 8, volume_lots_hundredths: 100, profit_minor: -100_000 })]
    expect(alertsOf('R9', seen([lot(1, 413_950)], { deals: lost }))).toMatchObject([{ measured: { used_minor: 205_000, realized_loss_minor: 100_000 } }])
  })

  /** A stop moved back: the same two legs, never alerted, are over the budget now — "an SL move makes WC > B". */
  it('fires when a stop is moved away, and not twice for the same legs', () => {
    const calm = seen([lot(1, 414_000), lot(2, 415_000)])
    const moved = seen([lot(1, 414_000), lot(2, 413_900)])
    expect(alertsOf('R9', calm)).toEqual([])
    const first = alertsOf('R9', moved)
    expect(first).toMatchObject([{ subject: '1+2', measured: { used_minor: 210_000 } }])
    expect(alertsOf('R9', moved, firedFrom(first))).toEqual([])
  })

  it('alerts again when a leg is added', () => {
    const first = firedFrom(alertsOf('R9', seen([lot(1, 414_000), lot(2, 413_900)])))
    expect(alertsOf('R9', seen([lot(1, 414_000), lot(2, 413_900), lot(3, 414_900)]), first)).toMatchObject([{ subject: '1+2+3' }])
  })

  it('needs a position open: a realized loss alone is R1’s alert', () => {
    const lost = [deal({ entry: 'IN', position_id: 8 }), deal({ entry: 'OUT', position_id: 8, profit_minor: -250_000 })]
    expect(alertsOf('R9', seen([], { deals: lost }))).toEqual([])
  })

  it('judges by the halved budget on a day that started in drawdown: 1,500.00 is over 1,000.00', () => {
    const drawn = { history: { pnl_minor: 150_000, peak_pnl_minor: 500_000 } }
    expect(alertsOf('R9', seen([lot(1, 413_500)]))).toEqual([])
    expect(alertsOf('R9', seen([lot(1, 413_500)], drawn))).toMatchObject([{ measured: { budget_minor: 100_000, used_minor: 150_000, halved_by_drawdown: 1 } }])
  })

  it('judges nothing from a risk it does not know, is off with no budget, and unavailable without the deals', () => {
    const stopless = seen([lot(1, 413_000), lot(2, null)])
    expect(alertsOf('R9', stopless)).toEqual([])
    expect(evaluate(stopless, []).budget?.used).toEqual({ state: 'unknown', reason: 'no-stop' })
    expect(alertsOf('R9', seen([lot(1, 410_000)], { settings: { budget_bp: null } }))).toEqual([])
    expect(evaluate(facts({ today: 'unread', settings: ADDENDUM }), []).unavailable).toEqual(expect.arrayContaining(['R9', 'R13', 'R13a', 'R13b', 'R15']))
  })
})

describe('R13 — the profit lock', () => {
  const win = (profit_minor: number) => [deal({ entry: 'IN', position_id: 8 }), deal({ entry: 'OUT', position_id: 8, profit_minor })]

  it('is silent at +1,999.99 and fires level 3 at +2,000.00, floating included', () => {
    expect(alertsOf('R13', seen([], { deals: win(150_000), floating_minor: 49_999 }))).toEqual([])
    expect(alertsOf('R13', seen([], { deals: win(150_000), floating_minor: 50_000 }))).toEqual([{
      rule: 'R13', level: 3, subject: '', step: 0,
      measured: { day_pnl_minor: 200_000, trigger_minor: 200_000, lock_level_minor: 100_000, balance_at_day_start_minor: SOD, deals_until_unix: NOON - 3_600 },
    }])
    // With no deal yet today, the day's own start is what every later deal is after.
    expect(alertsOf('R13', seen([], { floating_minor: 200_000 }))).toMatchObject([{ measured: { deals_until_unix: DAY_START } }])
  })

  /** §9: triggered by floating P/L that then falls back — the lock is the stored alert, and it stays for the day. */
  it('fires once, and stays locked when the floating profit falls back below the trigger', () => {
    const first = firedFrom(alertsOf('R13', seen([], { floating_minor: 200_000 })), NOON - 300)
    const fellBack = seen([leg(1, { volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 415_000 }, NOON - 100)], { floating_minor: 50_000 })
    expect(alertsOf('R13', fellBack, first)).toEqual([])
    expect(alertsOf('R13b', fellBack, first)).toHaveLength(1)
  })

  it('is off unless both of the lock’s settings hold a number', () => {
    expect(alertsOf('R13', seen([], { floating_minor: 900_000, settings: { lock_trigger_bp: null, lock_level_bp: null } }))).toEqual([])
  })
})

describe('R13a — the lock holds and the stops do not keep the level', () => {
  const locked = firedFrom([{ rule: 'R13', level: 3, subject: '', step: 0, measured: {} }], NOON - 30)
  const banked = [deal({ entry: 'IN', position_id: 8 }), deal({ entry: 'OUT', position_id: 8, profit_minor: 120_000 })]

  /** Realized +1,200.00; the open leg's stop is 3.00 below its entry: −300.00. Secured 900.00 against 1,000.00. */
  it('fires level 2 when the stops would leave the day under +1,000.00', () => {
    expect(alertsOf('R13a', seen([lot(1, 414_700)], { deals: banked }), locked)).toEqual([{
      rule: 'R13a', level: 2, subject: '', step: 0, measured: { secured_minor: 90_000, lock_level_minor: 100_000, open_positions: 1 },
    }])
  })

  it('is silent once the stops keep it: the stop 2.00 below secures exactly 1,000.00', () => {
    expect(alertsOf('R13a', seen([lot(1, 414_800)], { deals: banked }), locked)).toEqual([])
  })

  /** §9: realized alone is +1,200.00, over the level — with the open leg at break-even nothing more is asked. */
  it('is silent when the realized profit alone covers the level and the open stop gives none of it back', () => {
    expect(alertsOf('R13a', seen([lot(1, 415_000)], { deals: banked }), locked)).toEqual([])
  })

  it('repeats every 60 s from the lock, and not within the minute', () => {
    const open = seen([lot(1, 414_700)], { deals: banked })
    const first = [...locked, ...firedFrom(alertsOf('R13a', open, locked))]
    expect(alertsOf('R13a', { ...open, brokerNowUnix: NOON + 29 }, first)).toEqual([])
    expect(alertsOf('R13a', { ...open, brokerNowUnix: NOON + 30 }, first)).toMatchObject([{ step: 1 }])
  })

  it('says nothing before the lock, with nothing open, or of a stop it cannot price', () => {
    const open = seen([lot(1, 414_700)], { deals: banked })
    expect(alertsOf('R13a', open)).toEqual([])
    expect(alertsOf('R13a', seen([], { deals: banked }), locked)).toEqual([])
    expect(alertsOf('R13a', seen([lot(1, null)], { deals: banked }), locked)).toEqual([])
  })
})

describe('R13b — a position opened after the lock', () => {
  /** The lock fired on a read whose newest deal was stamped NOON − 300, by the broker's own clock. */
  const lockedAt = (alertTime: number) => firedFrom([{ rule: 'R13', level: 3, subject: '', step: 0, measured: { deals_until_unix: NOON - 300 } }], alertTime)

  it('fires level 3 for one opened after it, once, and not for the deal the lock itself last saw', () => {
    const before = leg(1, {}, NOON - 300)
    const after = leg(2, { volume_lots_hundredths: 10 }, NOON - 240)
    const first = alertsOf('R13b', seen([before, after]), lockedAt(NOON - 290))
    expect(first).toEqual([{ rule: 'R13b', level: 3, subject: 'POSITION:2', step: 0, measured: { symbol: 'XAUUSD', volume_lots_hundredths: 10 } }])
    expect(alertsOf('R13b', seen([before, after]), [...lockedAt(NOON - 290), ...firedFrom(first)])).toEqual([])
  })

  /**
   * The host's clock 45 s slow against the broker's: the lock's alert is stamped NOON − 345 though the broker stood at
   * NOON − 300. A position opened at NOON − 320, before the lock, is stamped "after" the alert's time — and is not
   * flagged, because the lock's read already held it. The same with the host fast: one opened after is not missed.
   */
  it('judges "after" by the broker’s clock on both sides, never by the alert’s host-derived time', () => {
    const before = leg(1, {}, NOON - 320)
    const after = leg(2, {}, NOON - 280)
    expect(alertsOf('R13b', seen([before, after]), lockedAt(NOON - 345)).map((alert) => alert.subject)).toEqual(['POSITION:2'])
    expect(alertsOf('R13b', seen([before, after]), lockedAt(NOON - 250)).map((alert) => alert.subject)).toEqual(['POSITION:2'])
  })
})

describe('R14 — a position open before the broker’s day ends', () => {
  const END = 23 * 60 + 55 // 23:55 on the broker's clock
  const at = (hour: number, minute: number, second = 0) => DAY_START + hour * 3_600 + minute * 60 + second
  const open = (now: number, rollover_minute: number | null = END) => seen([lot(1, 414_000)], { now, settings: { rollover_minute } })

  it('is off until he has set when the day ends', () => {
    expect(alertsOf('R14', open(at(23, 54), null))).toEqual([])
  })

  it('is silent 15 minutes and a second before, level 2 at 15 minutes, level 3 at 5', () => {
    expect(alertsOf('R14', open(at(23, 39, 59)))).toEqual([])
    expect(alertsOf('R14', open(at(23, 40)))).toEqual([{ rule: 'R14', level: 2, subject: '', step: 15, measured: { open_positions: 1, seconds_left: 900, rollover_minute: END } }])
    expect(alertsOf('R14', open(at(23, 50)))).toMatchObject([{ level: 3, step: 5, measured: { seconds_left: 300 } }])
  })

  it('fires the 5-minute step after the 15, each once, and the 5 alone when the journal starts inside it', () => {
    const fifteen = firedFrom(alertsOf('R14', open(at(23, 40))))
    expect(alertsOf('R14', open(at(23, 45)), fifteen)).toEqual([])
    const five = alertsOf('R14', open(at(23, 50)), fifteen)
    expect(five).toMatchObject([{ step: 5 }])
    expect(alertsOf('R14', open(at(23, 52)), [...fifteen, ...firedFrom(five)])).toEqual([])
    expect(alertsOf('R14', open(at(23, 52)), firedFrom(five))).toEqual([])
  })

  it('says nothing with nothing open', () => {
    expect(alertsOf('R14', seen([], { now: at(23, 54), settings: { rollover_minute: END } }))).toEqual([])
  })

  /** Midnight as the end of the day is minute 0 — of the NEXT broker day; at 23:50 it is ten minutes away, not past. */
  it('reads minute 0 as the coming midnight, and a minute already past as tomorrow’s', () => {
    expect(secondsToMinuteOfDay(at(23, 50), DAY_START, 0)).toBe(600)
    expect(secondsToMinuteOfDay(at(23, 56), DAY_START, END)).toBe(86_400 - 60)
    expect(alertsOf('R14', open(at(23, 50), 0))).toMatchObject([{ level: 2, step: 15 }])
    expect(alertsOf('R14', open(at(23, 56)))).toEqual([])
  })

  it('needs neither the deals nor the recorder', () => {
    const blind = facts({ today: 'unread', history: null, positions: [position()], now: at(23, 50), settings: { rollover_minute: END }, stops: { state: 'none' } })
    expect(evaluate(blind, []).alerts.map((alert) => alert.rule)).toEqual(['R14'])
  })
})

describe('R15 — the day’s numbers, once', () => {
  it('says the budget, the lock, the risk per trade and the drawdown state at level 2', () => {
    expect(alertsOf('R15', seen([]))).toEqual([{
      rule: 'R15', level: 2, subject: '', step: 0,
      measured: {
        budget_minor: 200_000, balance_at_day_start_minor: SOD, halved_by_drawdown: 0, in_drawdown: 0,
        lock_trigger_minor: 200_000, lock_level_minor: 100_000, risk_per_trade_minor: 100_000,
      },
    }])
  })

  it('says the halved figures on a day that started in drawdown', () => {
    const drawn = seen([], { history: { pnl_minor: 150_000, peak_pnl_minor: 500_000 } })
    expect(alertsOf('R15', drawn)).toMatchObject([{ measured: { budget_minor: 100_000, halved_by_drawdown: 1, in_drawdown: 1, risk_per_trade_minor: 50_000 } }])
  })

  it('fires once a broker day', () => {
    const first = firedFrom(alertsOf('R15', seen([])))
    expect(alertsOf('R15', seen([]), first)).toEqual([])
  })

  /** Broker 00:10 is his 00:40. With his hours at 09:00–21:00 it waits; at broker 08:30 — his 09:00 — it speaks. */
  it('waits for his allowed hours when he has set them, so the broker’s midnight does not ring his phone', () => {
    const hours = { allowed_from_minute: 540, allowed_to_minute: 1_260 }
    expect(alertsOf('R15', seen([], { now: DAY_START + 600, settings: hours }))).toEqual([])
    expect(alertsOf('R15', seen([], { now: DAY_START + 8 * 3_600 + 29 * 60 + 59, settings: hours }))).toEqual([])
    expect(alertsOf('R15', seen([], { now: DAY_START + 8 * 3_600 + 30 * 60, settings: hours }))).toHaveLength(1)
    expect(alertsOf('R15', seen([], { now: DAY_START + 600 }))).toHaveLength(1)
  })

  it('leaves out what he has not set, and is off with no budget', () => {
    const bare = seen([], { settings: { lock_trigger_bp: null, lock_level_bp: null }, limits: { risk_pct_max_bp: null } })
    expect(alertsOf('R15', bare)).toMatchObject([{ measured: { budget_minor: 200_000, balance_at_day_start_minor: SOD, halved_by_drawdown: 0, in_drawdown: 0 } }])
    expect(Object.keys(alertsOf('R15', bare)[0]?.measured ?? {})).toHaveLength(4)
    expect(alertsOf('R15', seen([], { settings: { budget_bp: null } }))).toEqual([])
  })
})

describe('R16 — a stop moved away from price', () => {
  const LOGIN = 53_196_379
  const long = position({ ticket: 'POSITION:386000001', entry_scaled: 415_000, stop_scaled: 413_500 })
  const line = (seconds: number, sl: string, type: 'POSITION' | 'STARTUP' = 'POSITION', positionNumber = 386_000_001) => ({
    type, broker_time_msc: (DAY_START + seconds) * 1000, account: LOGIN, position: positionNumber, deal: 0, symbol: 'XAUUSD', sl, tp: '0.00',
  })
  const opening = deal({ entry: 'IN', position_id: 386_000_001, order: 700 })
  const read = (events: ReturnType<typeof line>[], positions = [long], orderStop: number | null | 'unread' = 414_000) => stopWidenings({
    login: LOGIN, positions, events, dayStartUnix: DAY_START,
    deals: orderStop === 'unread' ? [] : [opening], openingOrders: orderStop === 'unread' ? [] : [{ order: 700, stop_scaled: orderStop, target_scaled: null }],
  })

  it('sees the opening order’s 4140.00 moved to 4135.00, and a later move further away', () => {
    expect(read([line(100, '4135.00'), line(200, '4130.00')])).toEqual([
      { ticket: 'POSITION:386000001', symbol: 'XAUUSD', price_scale: 100, from_scaled: 414_000, to_scaled: 413_500, broker_time_unix: DAY_START + 100 },
      { ticket: 'POSITION:386000001', symbol: 'XAUUSD', price_scale: 100, from_scaled: 413_500, to_scaled: 413_000, broker_time_unix: DAY_START + 200 },
    ])
  })

  it('does not call a stop moved toward price, set for the first time, or removed, a widening', () => {
    expect(read([line(100, '4145.00'), line(200, '4150.00')])).toEqual([])
    expect(read([line(100, '4135.00')], [long], null)).toEqual([])
    expect(read([line(100, '0.00'), line(200, '4120.00')])).toEqual([])
  })

  it('mirrors for a short: a higher stop is the wider one', () => {
    const short = position({ ticket: 'POSITION:386000001', direction: 'SHORT', entry_scaled: 415_000, stop_scaled: 416_500 })
    expect(read([line(100, '4160.00'), line(200, '4165.00'), line(300, '4155.00')], [short], null)).toMatchObject([{ from_scaled: 416_000, to_scaled: 416_500 }])
  })

  it('guesses nothing before its first reading when the opening order was not read, and reads on from there', () => {
    expect(read([line(100, '4135.00'), line(200, '4130.00')], [long], 'unread')).toMatchObject([{ from_scaled: 413_500, to_scaled: 413_000 }])
  })

  /** The EA was off and came back: its STARTUP line is a reading like any other — the stop IS lower than it was. */
  it('takes a STARTUP line as a reading, starts again after one it cannot read, and ignores other positions and logins', () => {
    expect(read([line(100, '4138.00', 'STARTUP')])).toMatchObject([{ from_scaled: 414_000, to_scaled: 413_800 }])
    expect(read([line(100, '4135.123'), line(200, '4130.00')])).toEqual([])
    expect(read([line(100, '4100.00', 'POSITION', 999)])).toEqual([])
    expect(read([{ ...line(100, '4100.00'), account: 96_938 }])).toEqual([])
  })

  it('leaves yesterday’s widening to yesterday, and still compares today’s line with it', () => {
    expect(read([line(-600, '4135.00'), line(50, '4130.00')])).toMatchObject([{ from_scaled: 413_500, to_scaled: 413_000, broker_time_unix: DAY_START + 50 }])
  })

  it('fires level 3 once per widening, named by the line’s second of the day', () => {
    const widenings = read([line(100, '4135.00'), line(200, '4130.00')])
    const given = seen([], { positions: [long], stops: { state: 'read', widenings } })
    const first = alertsOf('R16', given)
    expect(first).toEqual([
      { rule: 'R16', level: 3, subject: 'POSITION:386000001', step: 100, measured: { symbol: 'XAUUSD', price_scale: 100, from_scaled: 414_000, to_scaled: 413_500 } },
      { rule: 'R16', level: 3, subject: 'POSITION:386000001', step: 200, measured: { symbol: 'XAUUSD', price_scale: 100, from_scaled: 413_500, to_scaled: 413_000 } },
    ])
    // A journal restarted mid-day reads the same file and the same stored alerts: nothing fires again.
    expect(alertsOf('R16', given, firedFrom(first))).toEqual([])
    expect(alertsOf('R16', given, firedFrom(first.slice(0, 1)))).toMatchObject([{ step: 200 }])
  })

  /** Addendum §12: an account where no recorder runs — never inferred from two polls, and said so. */
  /** Widened and then hit inside one tick: the terminal no longer holds it, and the file still says what was done. */
  it('still judges a position that has already closed, by its opening deal’s side — and leaves one it cannot place alone', () => {
    expect(read([line(100, '4135.00')], [])).toMatchObject([{ ticket: 'POSITION:386000001', from_scaled: 414_000, to_scaled: 413_500 }])
    const sold = { ...opening, deal_type: 'SELL' as const }
    const shortClosed = stopWidenings({
      login: LOGIN, positions: [], events: [line(100, '4160.00'), line(200, '4165.00')], dayStartUnix: DAY_START, deals: [sold], openingOrders: [],
    })
    expect(shortClosed).toMatchObject([{ from_scaled: 416_000, to_scaled: 416_500 }])
    expect(read([line(100, '4135.00'), line(200, '4130.00')], [], 'unread')).toEqual([])
  })

  it('knows when the file does not yet say what the terminal says', () => {
    expect(linesMatchStops(LOGIN, [long], [line(100, '4135.00')])).toBe(true)
    expect(linesMatchStops(LOGIN, [long], [line(100, '4135.00'), line(50, '4120.00')])).toBe(true)
    expect(linesMatchStops(LOGIN, [long], [line(100, '4140.00')])).toBe(false)
    // A stop its order carried writes no line: nothing to disagree with.
    expect(linesMatchStops(LOGIN, [long], [])).toBe(true)
    expect(linesMatchStops(LOGIN, [{ ...long, stop_scaled: null }], [line(100, '0.00')])).toBe(true)
  })

  it('is not available on an account with no recorder, and unavailable when the files were not read', () => {
    const none = evaluate(seen([], { stops: { state: 'none' } }), [])
    expect(none.noRecorder).toEqual(['R16'])
    expect(none.unavailable).not.toContain('R16')
    expect(evaluate(seen([], { stops: { state: 'unread' } }), []).unavailable).toEqual(['R16'])
  })
})

describe('R3 with a budget set', () => {
  const stopless = position({ ticket: 'POSITION:386788801', stop_scaled: null, opened_broker_time_unix: NOON - 60 })

  it('is level 3 while a daily risk budget is set, and level 2 without one', () => {
    expect(alertsOf('R3', facts({ positions: [stopless], settings: { budget_bp: 200 } }))).toMatchObject([{ level: 3, step: 0 }])
    expect(alertsOf('R3', facts({ positions: [stopless] }))).toMatchObject([{ level: 2, step: 0 }])
  })
})

describe('the guard as a whole, with the budget on', () => {
  /** Connector-only (Addendum §12): no recorder, and every budget rule still judges from the positions and the deals. */
  it('judges the budget, the lock and the day’s end with no recorder at all', () => {
    const lost = [deal({ entry: 'IN', position_id: 8 }), deal({ entry: 'OUT', position_id: 8, profit_minor: -100_000 })]
    const given = seen([lot(1, 413_950)], { deals: lost, stops: { state: 'none' }, now: DAY_START + 23 * 3_600 + 50 * 60, settings: { rollover_minute: 0 } })
    const judged = evaluate(given, [])
    // R11 with them since 5L-B2: after a 1,000.00 loss the first leg may risk 500.00, and this one risks 1,050.00.
    expect(judged.alerts.map((alert) => alert.rule)).toEqual(['R1', 'R4', 'R9', 'R11', 'R14', 'R15'])
    expect(judged.unavailable).toEqual([])
    expect(judged.noRecorder).toEqual(['R16'])
  })

  /** A terminal that reconnects, or a journal restarted mid-day: the same facts and the same stored alerts. */
  it('fires nothing twice when the same facts come back', () => {
    const given = seen([lot(1, 413_000), lot(2, 413_900)], { floating_minor: 300_000 })
    const first = evaluate(given, [])
    // Two legs of one direction are a pyramid (5L-B2): the add stands on a leg still at risk (R10), and both are over the formula (R11).
    expect(first.alerts.map((alert) => alert.rule)).toEqual(['R4', 'R9', 'R10', 'R11', 'R11', 'R13', 'R15'])
    // The lock is in force from the tick after it fired: that tick asks for the stops once (R13a) — and then nothing.
    const second = evaluate(given, firedFrom(first.alerts))
    expect(second.alerts.map((alert) => alert.rule)).toEqual(['R13a'])
    expect(evaluate(given, firedFrom([...first.alerts, ...second.alerts])).alerts).toEqual([])
  })

  /**
   * R18 and R19 are the recording's, not the engine's (5L-B), R21 the chart pictures' look (5L-C), R22–R23 the
   * calendar's and R24 the price alerts' (5L-D): every other id
   * has its rule, once, in the list's order.
   */
  it('has every rule of the list once, in the list’s order', () => {
    expect(GUARD_RULES.map((rule) => rule.id)).toEqual(RULE_IDS.filter((id) => !RECORDING_RULE_IDS.includes(id)))
    expect(RULE_IDS.filter((id) => RECORDING_RULE_IDS.includes(id))).toEqual(['R18', 'R19', 'R21', 'R22', 'R23', 'R24'])
  })
})
