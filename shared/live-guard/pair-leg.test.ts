import { describe, expect, it } from 'vitest'

import { legsAfter, otherHalfWritten } from '../day-sync/renumber.ts'
import { pyramidsOf } from '../pyramids.ts'
import { evaluate } from './evaluate.ts'
import type { SizedLeg } from './facts.ts'
import { positionsOpenedToday } from './positions-today.ts'
import { rowOf } from './pyramid-view.ts'
import { sizingStatusOf } from './sizing-status.ts'
import { deal, facts, firedFrom, NOON, position } from './test-facts.ts'

/**
 * **A two-target plan's two positions are one leg of the pyramid** (PLAN-PARTS-2, D-1241), on `pyramid-rules.test.ts`' account:
 *
 *   balance at day start 100,000.00     budget 2% → 2,000.00     per-trade risk 1% → 1,000.00
 *   XAUUSD 100.00 per 1.00 of price per 1.00 lot: 0.60 lot at a 10.00 stop risks 600.00, a lot step 10.00
 *
 *   the pair, leg 1: 0.50 + 0.50 lot → 1,000.00 of an allowed 1,000.00; 0.60 + 0.60 → 1,200.00, each half inside it alone
 *   the add, leg 2: allowed 1,000.00 × 0.50 = 500.00
 *
 * Positions 1 and 2 are the halves, by orders 71 and 72, one second apart; position 3 opens ten minutes later.
 *
 * Red-proofs, each against this file alone: the pair as two legs; each half judged alone by R11; half 2's row given an
 * allowance; the later look-up taking half 2's row; a pair that is an add said twice by R10, by R12; the pair counted as two trades;
 * a pair counted twice when its first half closed before the second filled;
 * a refused pair moving the legs after it down twice.
 */
const PAIRS: ReadonlyMap<number, number> = new Map([[72, 71]])
const AT_ENTRY = 415_000
type Leg = ReturnType<typeof leg>
const leg = (number: number, order: number, seconds: number, at: Parameters<typeof position>[0] = {}) => {
  const openedAt = NOON - 3_000 + seconds
  const volume_lots_hundredths = at.volume_lots_hundredths ?? 50
  return {
    position: position({ ticket: `POSITION:${String(number)}`, entry_scaled: AT_ENTRY, stop_scaled: 414_000, opened_broker_time_unix: openedAt, ...at, volume_lots_hundredths }),
    opening: deal({ entry: 'IN', position_id: number, order, ticket: `DEAL:${String(number * 10)}`, volume_lots_hundredths, broker_time_unix: openedAt }),
  }
}
const half1 = (lots = 50, at: Parameters<typeof position>[0] = {}) => leg(1, 71, 0, { ...at, volume_lots_hundredths: lots })
const half2 = (lots = 50, at: Parameters<typeof position>[0] = {}) => leg(2, 72, 1, { ...at, volume_lots_hundredths: lots })
/** 0.64 lot at an 8.00 stop risks 512.00 — two steps of 8.00 are more than its 500.00 allows with the tolerance. */
const third = (at: Parameters<typeof position>[0] = {}) => leg(3, 73, 600, { volume_lots_hundredths: 64, entry_scaled: 417_000, stop_scaled: 416_200, ...at })

function seen(legs: readonly Leg[], more: { readonly legs?: SizedLeg[]; readonly deals?: ReturnType<typeof deal>[]; readonly max_adds?: number; readonly pairs?: ReadonlyMap<number, number> } = {}) {
  const given = facts({
    sod_minor: 10_000_000, positions: legs.map((one) => one.position), deals: [...legs.map((one) => one.opening), ...(more.deals ?? [])],
    settings: { budget_bp: 200, lock_trigger_bp: null, lock_level_bp: null, max_adds: more.max_adds ?? 0 }, ...(more.legs === undefined ? {} : { legs: more.legs }),
  })
  if (given.today === null) throw new Error('unread')
  return { ...given, today: { ...given.today, pairs: more.pairs ?? PAIRS } }
}
const pyramidAlerts = (given: ReturnType<typeof seen>, fired = firedFrom([])) =>
  evaluate(given, fired).alerts.filter((alert) => ['R10', 'R11', 'R12'].includes(alert.rule)).map((alert) => [alert.rule, alert.subject])
const r11 = (given: ReturnType<typeof seen>) => evaluate(given, []).alerts.filter((alert) => alert.rule === 'R11')
const rowsOf = (given: ReturnType<typeof seen>) => (evaluate(given, []).pyramids?.fresh ?? []).map(rowOf)
const row = (position_id: number, leg_index: number, allowed_risk_minor: number | null, risk_minor: number): SizedLeg =>
  ({ position_id, pyramid_id: 'DEAL:10', leg_index, room_before_minor: 200_000, allowed_risk_minor, risk_minor })
/** The pair as an earlier tick wrote it down. */
const RECORDED = [row(2, 1, null, 50_000), row(1, 1, 100_000, 100_000)]

describe('which legs they are', () => {
  it('both are leg 1 of the pyramid the earlier half opened; the position after them is leg 2', () => {
    const legs = pyramidsOf([half1().opening, half2().opening, third().opening], PAIRS)
    expect([legs.get(1), legs.get(2), legs.get(3)]).toEqual([
      { state: 'leg', pyramid_id: 'DEAL:10', leg_index: 1 }, { state: 'leg', pyramid_id: 'DEAL:10', leg_index: 1, half_of: 1 }, { state: 'leg', pyramid_id: 'DEAL:10', leg_index: 2 },
    ])
  })

  it('the half that opened first leads, whichever it is, so no number changes when the other opens', () => {
    const swapped = new Map([[71, 72]]) // position 1's order is half 2's
    expect(pyramidsOf([half1().opening], swapped).get(1)).toEqual({ state: 'leg', pyramid_id: 'DEAL:10', leg_index: 1 })
    expect(pyramidsOf([half1().opening, half2().opening], swapped).get(2)).toMatchObject({ leg_index: 1, half_of: 1 })
  })

  it('a position between the halves is leg 2, and a half opened after the other closed begins its own', () => {
    const between = leg(3, 73, 1)
    expect([...pyramidsOf([half1().opening, between.opening, leg(2, 72, 5).opening], PAIRS)].map(([id, one]) => [id, one.state === 'leg' && one.leg_index])).toEqual([[1, 1], [3, 2], [2, 1]])
    const closed = deal({ entry: 'OUT', position_id: 1, deal_type: 'SELL', volume_lots_hundredths: 50, broker_time_unix: NOON - 2_900 })
    expect(pyramidsOf([half1().opening, closed, leg(2, 72, 600).opening], PAIRS).get(2)).toEqual({ state: 'leg', pyramid_id: 'DEAL:20', leg_index: 1 })
  })

  it('two positions that are no pair are two legs, as they were', () => {
    expect(pyramidsOf([half1().opening, half2().opening]).get(2)).toEqual({ state: 'leg', pyramid_id: 'DEAL:10', leg_index: 2 })
  })
})

describe('what the guard says of them', () => {
  it('a pair at its allowance: no R10, no R12 with no add allowed, no R11 — and one row that holds it', () => {
    const given = seen([half1(), half2()])
    expect(pyramidAlerts(given)).toEqual([])
    expect(rowsOf(given)).toEqual([row(1, 1, 100_000, 100_000), row(2, 1, null, 50_000)])
  })

  it('R11 judges the pair once, on its sum: each half is inside the allowance alone', () => {
    const over = seen([half1(60), half2(60)])
    expect(r11(over)).toMatchObject([{ subject: 'POSITION:1', measured: { volume_lots_hundredths: 120, leg_index: 1, risk_minor: 120_000, allowed_risk_minor: 100_000, room_before_minor: 200_000 } }])
    expect(pyramidAlerts(over, firedFrom(r11(over)))).toEqual([])
    expect(r11(seen([half1(60)])), 'one half filled').toEqual([])
  })

  it('half 2 filled on a later look: the pair is judged then, unless R11 spoke of it already or half 1 has closed', () => {
    const first = [row(1, 1, 100_000, 60_000)]
    const over = seen([half1(60), half2(60)], { legs: first })
    expect(r11(over)).toMatchObject([{ subject: 'POSITION:2', measured: { volume_lots_hundredths: 120, risk_minor: 120_000, allowed_risk_minor: 100_000 } }])
    expect(rowsOf(over)).toEqual([row(2, 1, null, 60_000)])
    expect(r11(seen([half1(), half2()], { legs: first.map((one) => ({ ...one, risk_minor: 50_000 })) }))).toEqual([])
    expect(pyramidAlerts(over, [...firedFrom([]), ...firedFrom(r11(seen([half1(120)])))])).toEqual([])
  })

  it('a genuine third position is leg 2: R10, R11 and R12 all fire for it, and for nothing else', () => {
    const given = seen([half1(), half2(), third()], { legs: RECORDED })
    expect(pyramidAlerts(given)).toEqual([['R10', 'POSITION:3'], ['R11', 'POSITION:3'], ['R12', 'POSITION:3']])
    const [r10] = evaluate(given, []).alerts.filter((alert) => alert.rule === 'R10')
    expect(r10?.measured).toMatchObject({ leg_index: 2, legs_at_risk: 1 })
    expect(r11(given)).toMatchObject([{ measured: { leg_index: 2, risk_minor: 51_200, allowed_risk_minor: 50_000, q_hundredths: 50 } }])
    expect(rowsOf(given)).toMatchObject([{ position_id: 3, leg_index: 2, allowed_risk_minor: 50_000 }])
  })

  it('a pair that is itself an add is said once by R10 and once by R12, at its first half', () => {
    const before = leg(9, 90, -600, { volume_lots_hundredths: 10 })
    const given = seen([before, half1(), half2()], { legs: [{ ...row(9, 1, 100_000, 10_000), pyramid_id: 'DEAL:90' }] })
    const said = pyramidAlerts(given)
    expect(said.filter(([rule]) => rule !== 'R11')).toEqual([['R10', 'POSITION:1'], ['R12', 'POSITION:1']])
    // Half 1 has closed since: nothing new is said of half 2.
    const closed = deal({ entry: 'OUT', position_id: 1, deal_type: 'SELL', volume_lots_hundredths: 50, broker_time_unix: NOON - 100 })
    const later = seen([before, half2()], { legs: [{ ...row(9, 1, 100_000, 10_000), pyramid_id: 'DEAL:90' }], deals: [half1().opening, closed] })
    expect(pyramidAlerts(later, firedFrom(evaluate(given, []).alerts)).filter(([rule]) => rule !== 'R11')).toEqual([])
  })
})

describe('what counts legs', () => {
  it('a half whose other half is already a card at its leg says so; one whose is not, and a leg that is no half, do not', () => {
    const legs = pyramidsOf([half1().opening, half2().opening, third().opening], PAIRS)
    const of = (id: number, cards: { pyramid_id: string; leg_index: number }[]) => { const one = legs.get(id); return one?.state === 'leg' ? otherHalfWritten(one, id, legs, cards) : null }
    const written = [{ pyramid_id: 'DEAL:10', leg_index: 1 }, { pyramid_id: 'DEAL:10', leg_index: 2 }]
    expect([of(1, written), of(2, written), of(2, []), of(3, written)]).toEqual([{ other_half_written: true }, { other_half_written: true }, {}, {}])
  })

  it('the day’s trades: the pair is one, and an add none', () => {
    const given = seen([half1(), half2(), third()])
    const { figures } = evaluate(given, [])
    if (figures === null) throw new Error('unread')
    expect(positionsOpenedToday(given, figures)).toBe(1)
  })

  it('and one at every moment of the pair: one half in, both in, one closed, and the second in only after the first closed (D-1242)', () => {
    const out = (number: number, seconds: number) => deal({ entry: 'OUT', position_id: number, deal_type: 'SELL', volume_lots_hundredths: 50, broker_time_unix: NOON - 3_000 + seconds })
    const count = (legs: readonly Leg[], deals: ReturnType<typeof deal>[] = [], pairs = PAIRS) => {
      const given = seen(legs, { deals, pairs })
      const { figures } = evaluate(given, [])
      if (figures === null) throw new Error('unread')
      return positionsOpenedToday(given, figures)
    }
    const [one, two] = [half1(), half2()]
    expect([count([one]), count([one, two]), count([two], [one.opening, out(1, 900)]), count([], [one.opening, two.opening, out(1, 900), out(2, 1_800)])]).toEqual([1, 1, 1, 1])
    const late = leg(2, 72, 1_200)
    expect(count([late], [one.opening, out(1, 900)]), 'the second filled after the first had closed').toBe(1)
    expect(count([late], [one.opening, out(1, 900)], new Map([[71, 72]])), 'whichever half opened first').toBe(1)
    expect(count([late], [one.opening, out(1, 900)], new Map()), 'two plans are two trades').toBe(2)
  })

  it('the sizing panel: one leg so far, one at risk, and the next is leg 2 sized from the pair’s row', () => {
    const given = seen([half1(), half2()], { legs: RECORDED })
    expect(sizingStatusOf(given, evaluate(given, []), false, null, [])?.pyramids).toEqual([
      { symbol: 'XAUUSD', direction: 'LONG', legs: 1, at_risk: 1, at_risk_legs: [1], earlier: [{ allowed_risk_minor: 100_000, room_before_minor: 200_000 }] },
    ])
  })

  it('a day sync’s refused add: a pair refused is one leg taken out, and stays one leg of its own', () => {
    const rows = ([[10, 1, null], [20, 2, true], [21, 2, true], [30, 3, true]] as const).map(([number, leg_index, add]) => ({ ticket: `DEAL:${String(number)}`, columns: { pyramid_id: 'DEAL:10', leg_index }, add }))
    const after = (refused: string[]) => [...legsAfter(rows as never, refused)].map(([ticket, one]) => [ticket, one.pyramid_id, one.leg_index])
    expect(after(['DEAL:20', 'DEAL:21'])).toEqual([['DEAL:10', 'DEAL:10', 1], ['DEAL:20', 'DEAL:20', 1], ['DEAL:21', 'DEAL:20', 1], ['DEAL:30', 'DEAL:10', 2]])
    // Half 1's card is written already, as leg 2: refusing half 2 frees no number, so the third leg stays the third.
    const late = [{ ...rows[2], add: { other_half_written: true } }, rows[3]]
    expect([...legsAfter(late as never, ['DEAL:21'])].map(([ticket, one]) => [ticket, one.leg_index])).toEqual([['DEAL:21', 1], ['DEAL:30', 3]])
    expect(after(['DEAL:21'])).toEqual([['DEAL:10', 'DEAL:10', 1], ['DEAL:20', 'DEAL:10', 2], ['DEAL:21', 'DEAL:21', 1], ['DEAL:30', 'DEAL:10', 3]])
  })
})
