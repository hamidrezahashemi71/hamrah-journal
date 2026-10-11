import { describe, expect, it } from 'vitest'

import { evaluate } from './evaluate.ts'
import type { SizedLeg } from './facts.ts'
import { rowOf } from './pyramid-view.ts'
import { DAY_START, deal, facts, firedFrom, NOON, position } from './test-facts.ts'

/**
 * **R10, R11, R12 — the pyramid's rules** (5L-B2; Addendum B v0.3 §5 and the pyramid cases of §9), on the addendum's
 * own account, worked by hand:
 *
 *   balance at day start 100,000.00     budget 2% → 2,000.00     per-trade risk 1% → 1,000.00
 *   XAUUSD 100.00 per 1.00 of price per 1.00 lot; step 0.01 lot → a 10.00 stop is 10.00 a step, an 8.00 stop 8.00
 *
 *   leg 1   room 2,000.00 → allowed min(1,000.00, 1,000.00) = 1,000.00        q = 1 − 1,000 / 2,000 = 0.50
 *   leg 2   allowed 1,000.00 × 0.50 = 500.00          0.62 lot at 8.00 risks 496.00; 0.64 lot risks 512.00
 *   leg 3   allowed 500.00 × 0.50 = 250.00
 *
 * Legs are opened ten minutes apart, each while the one before is open, so the deals make them one pyramid.
 *
 * Red-proofs, each run against this file alone (fifteen): R10 for a first leg; R10 judged against a leg of another
 * pyramid; a stop exactly at the entry taken as at risk; a stopless earlier leg taken as safe; R10 twice; R11 with no
 * tolerance at all; R11 judging a leg already recorded; R11 across a missing leg-1 row; R11 twice; the room before a
 * leg taken as the room now; exit cost left out of that room; R12 at `>=`; R12 counting only the legs still open; R12
 * on while its setting is empty; R12 twice — each turned a case below red.
 */
const SOD = 10_000_000
const ADDENDUM = { budget_bp: 200, lock_trigger_bp: null, lock_level_bp: null }
type More = Parameters<typeof facts>[0]

/** Leg `n` of the day: opened `n × 10` minutes after 11:00, with its opening deal, so the deals order the legs. */
const leg = (number: number, at: Parameters<typeof position>[0] = {}) => {
  const openedAt = NOON - 3_600 + number * 600
  return {
    position: position({ ticket: `POSITION:${String(number)}`, volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 414_000, opened_broker_time_unix: openedAt, ...at }),
    opening: deal({
      entry: 'IN', position_id: number, ticket: `DEAL:${String(number * 10)}`, symbol: at.symbol ?? 'XAUUSD', deal_type: at.direction === 'SHORT' ? 'SELL' : 'BUY',
      volume_lots_hundredths: at.volume_lots_hundredths ?? 100, broker_time_unix: openedAt,
    }),
  }
}
const closeOf = (number: number, minutesAfterEleven: number, profit_minor = 0) =>
  deal({ entry: 'OUT', position_id: number, deal_type: 'SELL', volume_lots_hundredths: 100, profit_minor, broker_time_unix: NOON - 3_600 + minutesAfterEleven * 60 })

const seen = (legs: readonly ReturnType<typeof leg>[], more: More = {}) => facts({
  sod_minor: SOD, positions: legs.map((one) => one.position), ...more,
  deals: [...legs.map((one) => one.opening), ...(more.deals ?? [])].sort((a, b) => a.broker_time_unix - b.broker_time_unix),
  settings: { ...ADDENDUM, ...more.settings },
})
const alertsOf = (rule: string, given: ReturnType<typeof facts>, fired = firedFrom([])) => evaluate(given, fired).alerts.filter((alert) => alert.rule === rule)
const freshOf = (given: ReturnType<typeof facts>) =>
  (evaluate(given, []).pyramids?.fresh ?? []).map(rowOf)

/** A leg the guard already recorded. */
const row = (position_id: number, leg_index: number, allowed_risk_minor: number | null, more: Partial<SizedLeg> = {}): SizedLeg =>
  ({ position_id, pyramid_id: 'DEAL:10', leg_index, room_before_minor: 200_000, allowed_risk_minor, risk_minor: 0, ...more })

const AT_ENTRY = 415_000
const LEG2 = { volume_lots_hundredths: 62, entry_scaled: 417_000, stop_scaled: 416_200 }

describe('R10 — an add while an earlier leg is not at break-even', () => {
  it('fires level 2 for an add opened onto a leg whose stop is still on the losing side', () => {
    expect(alertsOf('R10', seen([leg(1), leg(2, LEG2)]))).toEqual([{
      rule: 'R10', level: 2, subject: 'POSITION:2', step: 0,
      measured: { symbol: 'XAUUSD', volume_lots_hundredths: 62, leg_index: 2, legs_at_risk: 1 },
    }])
  })

  it('is silent when the earlier leg’s stop is at its entry, or beyond it', () => {
    expect(alertsOf('R10', seen([leg(1, { stop_scaled: AT_ENTRY }), leg(2, LEG2)]))).toEqual([])
    expect(alertsOf('R10', seen([leg(1, { stop_scaled: 415_500 }), leg(2, LEG2)]))).toEqual([])
  })

  it('takes an earlier leg with no stop as not at break-even', () => {
    expect(alertsOf('R10', seen([leg(1, { stop_scaled: null }), leg(2, LEG2)]))).toMatchObject([{ subject: 'POSITION:2' }])
  })

  it('never fires for a first leg, nor for an add whose earlier leg has closed', () => {
    expect(alertsOf('R10', seen([leg(1)]))).toEqual([])
    // Leg 1 was stopped out at 11:25, after leg 2 opened at 11:20: leg 2 is still its pyramid's second, and stands alone.
    const stopped = [leg(1).opening, closeOf(1, 25, -100_000)]
    expect(alertsOf('R10', seen([leg(2, LEG2)], { deals: stopped }))).toEqual([])
  })

  it('keeps the other direction and another symbol out of it', () => {
    const short = leg(2, { direction: 'SHORT', entry_scaled: 417_000, stop_scaled: 417_800 })
    expect(alertsOf('R10', seen([leg(1), short]))).toEqual([])
    // A gold leg still at risk is no business of a US30 pyramid whose own first leg is at break-even.
    const other = [leg(2, { symbol: 'US30', stop_scaled: AT_ENTRY }), leg(3, { symbol: 'US30', ...LEG2 })]
    expect(alertsOf('R10', seen([leg(1), ...other]))).toEqual([])
  })

  it('judges a short pyramid mirrored', () => {
    const first = (stop_scaled: number) => leg(1, { direction: 'SHORT', stop_scaled })
    const add = leg(2, { direction: 'SHORT', entry_scaled: 413_000, stop_scaled: 413_800 })
    expect(alertsOf('R10', seen([first(416_000), add]))).toMatchObject([{ subject: 'POSITION:2' }])
    expect(alertsOf('R10', seen([first(415_000), add]))).toEqual([])
  })

  it('names every earlier leg still at risk, and fires once per add', () => {
    const three = seen([leg(1), leg(2, LEG2), leg(3, { volume_lots_hundredths: 50, entry_scaled: 419_000, stop_scaled: 418_500 })])
    const first = alertsOf('R10', three)
    expect(first.map((alert) => [alert.subject, alert.measured.legs_at_risk])).toEqual([['POSITION:2', 1], ['POSITION:3', 2]])
    expect(alertsOf('R10', three, firedFrom(first))).toEqual([])
  })

  /** B6 is a comparison of two prices: a symbol the journal has no instrument for is still judged. */
  it('needs no instrument, no budget and no recorder', () => {
    const given = seen([leg(1, { symbol: 'US500' }), leg(2, { symbol: 'US500', ...LEG2 })], { stops: { state: 'none' }, settings: { budget_bp: null } })
    expect(alertsOf('R10', given)).toMatchObject([{ subject: 'POSITION:2' }])
  })

  it('is unavailable when today’s deals were not read: a pyramid is not made out from the positions alone', () => {
    const blind = evaluate(facts({ today: 'unread', positions: [leg(1).position, leg(2, LEG2).position] }), [])
    expect(blind.alerts.filter((alert) => alert.rule === 'R10')).toEqual([])
    expect(blind.unavailable).toEqual(expect.arrayContaining(['R10', 'R12']))
  })
})

describe('sizing a leg once, when it is first seen', () => {
  it('leg 1 — 2,000.00 of room before it, 1,000.00 allowed, 1,000.00 risked', () => {
    expect(freshOf(seen([leg(1)]))).toEqual([{ position_id: 1, pyramid_id: 'DEAL:10', leg_index: 1, room_before_minor: 200_000, allowed_risk_minor: 100_000, risk_minor: 100_000 }])
  })

  it('leg 2 — after leg 1 went to break-even: 2,000.00 before it, 500.00 allowed, 496.00 risked', () => {
    const given = seen([leg(1, { stop_scaled: AT_ENTRY }), leg(2, LEG2)], { legs: [row(1, 1, 100_000)] })
    expect(freshOf(given)).toEqual([{ position_id: 2, pyramid_id: 'DEAL:10', leg_index: 2, room_before_minor: 200_000, allowed_risk_minor: 50_000, risk_minor: 49_600 }])
  })

  it('leg 3 — 250.00 allowed, from the two rows before it', () => {
    const third = leg(3, { volume_lots_hundredths: 50, entry_scaled: 419_000, stop_scaled: 418_500 })
    const given = seen([leg(1, { stop_scaled: 415_500 }), leg(2, { ...LEG2, stop_scaled: 417_000 }), third], { legs: [row(1, 1, 100_000), row(2, 2, 50_000)] })
    expect(freshOf(given)).toMatchObject([{ position_id: 3, leg_index: 3, room_before_minor: 200_000, allowed_risk_minor: 25_000, risk_minor: 25_000 }])
  })

  /** The alternative row: leg 1 stopped out for 1,000.00, so the next first leg has 1,000.00 of room and may risk 500.00. */
  it('a new first leg after a stop-out — 1,000.00 of room, 500.00 allowed', () => {
    const lost = [leg(1).opening, closeOf(1, 15, -100_000)]
    const next = leg(2, { volume_lots_hundredths: 50 })
    expect(freshOf(seen([next], { deals: lost }))).toEqual([{ position_id: 2, pyramid_id: 'DEAL:20', leg_index: 1, room_before_minor: 100_000, allowed_risk_minor: 50_000, risk_minor: 50_000 }])
  })

  /** Both first seen on one tick — the journal was started late. Leg 1's room is the room now plus what both use. */
  it('gives each of two legs first seen together the room there was before it', () => {
    const given = seen([leg(1), leg(2, LEG2)])
    expect(freshOf(given)).toMatchObject([
      { position_id: 1, room_before_minor: 200_000, allowed_risk_minor: 100_000 },
      { position_id: 2, room_before_minor: 100_000, allowed_risk_minor: 50_000 },
    ])
  })

  it('counts what closing the leg will cost in the room before it — and not in the leg’s own risk', () => {
    const paid = leg(1)
    const given = seen([{ ...paid, opening: { ...paid.opening, commission_minor: -700 } }])
    // 7.00 paid to open is today's realized loss: 1,993.00 of room before the leg, and half of that is allowed.
    expect(freshOf(given)).toMatchObject([{ room_before_minor: 199_300, allowed_risk_minor: 99_650, risk_minor: 100_000 }])
  })

  it('sizes nothing a second time, nothing with no budget, and nothing while the risk used is unknown', () => {
    expect(freshOf(seen([leg(1)], { legs: [row(1, 1, 100_000)] }))).toEqual([])
    expect(freshOf(seen([leg(1)], { settings: { budget_bp: null } }))).toEqual([])
    expect(freshOf(seen([leg(1), leg(2, { ...LEG2, stop_scaled: null })]))).toEqual([])
  })

  /**
   * `data-integrity-reviewer`, 5L-B2. Yesterday: leg 1 opened and closed, leg 2 opened and held. Today leg 3 is added.
   * Made out from the open positions' own openings alone, leg 2 would begin a pyramid and today's add would be its
   * second leg — while the day sync, reading every deal, writes the card as leg 3 of leg 1's pyramid.
   */
  it('numbers today’s add by its whole pyramid, the legs that closed before today included', () => {
    const yesterday = (number: number, entry: 'IN' | 'OUT', secondsBeforeMidnight: number) => deal({
      entry, position_id: number, ticket: `DEAL:${String(number * 10 + (entry === 'IN' ? 0 : 1))}`, deal_type: entry === 'IN' ? 'BUY' : 'SELL',
      volume_lots_hundredths: 100, broker_time_unix: DAY_START - secondsBeforeMidnight,
    })
    const held = position({ ticket: 'POSITION:2', volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 415_000, opened_broker_time_unix: DAY_START - 3_600 })
    const add = leg(3, LEG2)
    const older = [yesterday(1, 'IN', 7_200), yesterday(2, 'IN', 3_600), yesterday(1, 'OUT', 1_800)]
    const given = facts({
      sod_minor: SOD, positions: [held, add.position], deals: [add.opening], openingsBefore: [yesterday(2, 'IN', 3_600)], dealsBefore: older,
      legs: [row(2, 2, 50_000)], settings: { ...ADDENDUM, max_adds: 1 },
    })
    expect(freshOf(given)).toMatchObject([{ position_id: 3, pyramid_id: 'DEAL:10', leg_index: 3 }])
    expect(alertsOf('R12', given)).toMatchObject([{ subject: 'POSITION:3', measured: { adds: 2, max_adds: 1 } }])
  })

  /**
   * `data-integrity-reviewer`, 5L-B2. 1.00 lot opened for 7.00, half of it closed at no commission before the guard
   * first sized the leg: closing the 0.50 left costs 7.00 × 0.50 / 1.00 = 3.50 — the opening deal's own share. Counting
   * the closing deal among the openings would make it 7.00 × 0.50 / 1.50 = 2.34.
   *   used = 7.00 realized + 500.00 to the stop + 3.50 = 510.50 → room 1,489.50; before the leg 1,489.50 + 503.50 = 1,993.00
   */
  it('reads what closing a fresh leg will cost from its opening deal alone, after a partial close', () => {
    const cut = leg(1, { volume_lots_hundredths: 50 })
    const opening = { ...cut.opening, volume_lots_hundredths: 100, commission_minor: -700 }
    const partial = deal({ entry: 'OUT', position_id: 1, deal_type: 'SELL', volume_lots_hundredths: 50, broker_time_unix: NOON - 600 })
    expect(freshOf(seen([{ ...cut, opening }], { deals: [partial] }))).toMatchObject([{ position_id: 1, room_before_minor: 199_300, risk_minor: 50_000 }])
  })

  it('does not guess a leg’s allowed risk across an earlier leg that was never recorded', () => {
    const given = seen([leg(1, { stop_scaled: AT_ENTRY }), leg(2, LEG2)], { legs: [row(1, 1, null)] })
    expect(freshOf(given)).toMatchObject([{ position_id: 2, allowed_risk_minor: null }])
    // Leg 1 closed before the guard ever saw it: leg 2 has no row to stand on.
    const gone = [leg(1).opening, closeOf(1, 25)]
    expect(freshOf(seen([leg(2, LEG2)], { deals: gone }))).toMatchObject([{ position_id: 2, leg_index: 2, allowed_risk_minor: null }])
  })
})

describe('R11 — a leg risks more than its formula allows, by more than one volume step', () => {
  it('is silent at the formula’s own size, and one step over it', () => {
    expect(alertsOf('R11', seen([leg(1)]))).toEqual([])
    expect(alertsOf('R11', seen([leg(1, { volume_lots_hundredths: 101 })]))).toEqual([]) // 1,010.00 = 1,000.00 + one step of 10.00
  })

  it('fires level 2 two steps over: 1.02 lot at a 10.00 stop risks 1,020.00 of an allowed 1,000.00', () => {
    expect(alertsOf('R11', seen([leg(1, { volume_lots_hundredths: 102 })]))).toEqual([{
      rule: 'R11', level: 2, subject: 'POSITION:1', step: 0,
      measured: {
        symbol: 'XAUUSD', volume_lots_hundredths: 102, leg_index: 1, risk_minor: 102_000, allowed_risk_minor: 100_000, step_risk_minor: 1_000,
        room_before_minor: 200_000, budget_minor: 200_000, room_minor: 98_000, q_hundredths: 50,
      },
    }])
  })

  it('judges an add against its own allowed risk: 0.62 lot is inside 500.00, 0.64 lot is not', () => {
    const second = (volume_lots_hundredths: number) => seen([leg(1, { stop_scaled: AT_ENTRY }), leg(2, { ...LEG2, volume_lots_hundredths })], { legs: [row(1, 1, 100_000)] })
    expect(alertsOf('R11', second(62))).toEqual([])
    expect(alertsOf('R11', second(63))).toEqual([]) // 504.00 ≤ 500.00 + a step of 8.00
    expect(alertsOf('R11', second(64))).toMatchObject([{ subject: 'POSITION:2', measured: { leg_index: 2, risk_minor: 51_200, allowed_risk_minor: 50_000, step_risk_minor: 800, q_hundredths: 50 } }])
  })

  /** Recorded on an earlier tick at its allowed size; the stop has since been moved away. That is R16's, not R11's. */
  it('judges a leg once, when it is first sized — never again from its row', () => {
    expect(alertsOf('R11', seen([leg(1, { stop_scaled: 413_000 })], { legs: [row(1, 1, 100_000, { risk_minor: 100_000 })] }))).toEqual([])
  })

  it('does not fire twice for one leg', () => {
    const over = seen([leg(1, { volume_lots_hundredths: 102 })])
    expect(alertsOf('R11', over, firedFrom(alertsOf('R11', over)))).toEqual([])
  })

  it('does not judge a leg whose allowed risk is not known', () => {
    expect(alertsOf('R11', seen([leg(1, { stop_scaled: AT_ENTRY }), leg(2, { ...LEG2, volume_lots_hundredths: 500 })], { legs: [row(1, 1, null)] }))).toEqual([])
  })

  it('is off with no daily budget, and unavailable when today’s deals were not read', () => {
    const off = evaluate(seen([leg(1, { volume_lots_hundredths: 300 })], { settings: { budget_bp: null } }), [])
    expect(off.alerts.filter((alert) => alert.rule === 'R11')).toEqual([])
    expect(off.unavailable).not.toContain('R11')
    expect(evaluate(facts({ today: 'unread', settings: ADDENDUM }), []).unavailable).toContain('R11')
  })

  it('is judged the same on an account with no recorder', () => {
    expect(alertsOf('R11', seen([leg(1, { volume_lots_hundredths: 102 })], { stops: { state: 'none' } }))).toHaveLength(1)
  })
})

describe('R12 — more adds than the maximum', () => {
  const four = [leg(1, { stop_scaled: AT_ENTRY }), leg(2, { stop_scaled: AT_ENTRY }), leg(3, { stop_scaled: AT_ENTRY }), leg(4, { stop_scaled: AT_ENTRY })]

  it('is silent at two adds — three legs — and fires level 2 for the third add', () => {
    expect(alertsOf('R12', seen(four.slice(0, 3)))).toEqual([])
    expect(alertsOf('R12', seen(four))).toEqual([{
      rule: 'R12', level: 2, subject: 'POSITION:4', step: 0,
      measured: { symbol: 'XAUUSD', volume_lots_hundredths: 100, adds: 3, max_adds: 2 },
    }])
  })

  it('follows his setting: none at all allowed, more allowed, and off when it is empty', () => {
    expect(alertsOf('R12', seen(four, { settings: { max_adds: 0 } })).map((alert) => alert.subject)).toEqual(['POSITION:2', 'POSITION:3', 'POSITION:4'])
    expect(alertsOf('R12', seen(four, { settings: { max_adds: 3 } }))).toEqual([])
    const off = evaluate(seen(four, { settings: { max_adds: null } }), [])
    expect(off.alerts.filter((alert) => alert.rule === 'R12')).toEqual([])
    expect(off.unavailable).not.toContain('R12')
  })

  /** Legs 2 and 3 were opened and closed again while leg 1 stayed open: leg 4 is still the pyramid's third add. */
  it('counts a leg that has since closed', () => {
    const gone = [leg(2).opening, closeOf(2, 25), leg(3).opening, closeOf(3, 35)]
    expect(alertsOf('R12', seen([four[0] ?? leg(1), leg(4, { stop_scaled: AT_ENTRY })], { deals: gone }))).toMatchObject([{ subject: 'POSITION:4', measured: { adds: 3 } }])
  })

  /** Opened and closed between two ticks: it is in the deals and was never an open position the guard saw. */
  it('reads the deals, so an add opened and closed between two looks still counts', () => {
    const quick = [leg(4).opening, closeOf(4, 41)]
    expect(alertsOf('R12', seen(four.slice(0, 3), { deals: quick }))).toMatchObject([{ subject: 'POSITION:4' }])
  })

  it('fires once per add, and needs no budget and no recorder', () => {
    const given = seen(four, { stops: { state: 'none' }, settings: { budget_bp: null } })
    const first = alertsOf('R12', given)
    expect(first).toHaveLength(1)
    expect(alertsOf('R12', given, firedFrom(first))).toEqual([])
  })
})

describe('the pyramid rules across a restart', () => {
  /** A journal restarted mid-day hands back the same facts, the alerts it stored and the legs it recorded. */
  it('fires nothing twice and sizes nothing twice', () => {
    const given = seen([leg(1), leg(2, { ...LEG2, volume_lots_hundredths: 64 })])
    const first = evaluate(given, [])
    expect(first.alerts.map((alert) => alert.rule)).toEqual(['R4', 'R10', 'R11', 'R15'])
    const recorded = (first.pyramids?.fresh ?? []).map(rowOf)
    const again = evaluate({ ...given, legs: recorded }, firedFrom(first.alerts))
    expect(again.alerts).toEqual([])
    expect(again.pyramids?.fresh).toEqual([])
  })
})
