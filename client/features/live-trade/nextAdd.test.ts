import { describe, expect, it } from 'vitest'

import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { nextAdd, type NextAddInput } from './nextAdd.ts'

/**
 * **«افزودن بعدی» on Addendum B's worked example** (FIELD-1B, D-580): balance at day start 100,000.00, B 2,000.00, the
 * per-trade risk 1,000.00, gold at 100.00 per 1.00 of price per lot.
 *
 *   leg   allowed    stop     cost unknown    at 7.00 a lot a side (D-421)
 *   1     1,000.00   10.00    1.00 lot        0.98 lot
 *   2       500.00    8.00    0.62 lot        0.61 lot
 *   3       250.00    5.00    0.50 lot        0.48 lot
 *
 * The entry is the quote's side that fills the add — the Ask for a long, the Bid for a short — and the stop is the
 * distance he typed away from it. Red-proofs, each against this file alone: the Bid taken for a long's entry; the
 * distance added on a long's side; B6 said as met while a leg is at risk; the maximum counted one add early; the
 * minimum-volume line dropped into the panel's reasons — each turned a case below red.
 */
const GOLD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const BUDGET: BudgetStatus = {
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 },
  lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } },
}
const PAID = { XAUUSD: { paid_minor: 700, volume_lots_hundredths: 100 } }
const FIRST = { allowed_risk_minor: 100_000, room_before_minor: 200_000 }
const SECOND = { allowed_risk_minor: 50_000, room_before_minor: 200_000 }

type Pyramid = SizingStatus['pyramids'][number]
const pyramid = (legs: number, earlier: Pyramid['earlier'], at_risk_legs: readonly number[] = [], direction: Pyramid['direction'] = 'LONG'): Pyramid =>
  ({ symbol: 'XAUUSD', direction, legs, at_risk: at_risk_legs.length, at_risk_legs, earlier })
const sizingOf = (pyramids: readonly Pyramid[], commissions: SizingStatus['commissions'] = {}): SizingStatus =>
  ({ per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids, lock_stops: null, commissions })

const ask = (more: Partial<NextAddInput> = {}) => nextAdd({
  budget: BUDGET, sizing: sizingOf([]), symbol: 'XAUUSD', direction: 'LONG', instrument: GOLD,
  quote: { bid_scaled: 414_970, ask_scaled: 415_000 }, distanceScaled: 1_000, weightBp: 10_000, prop: null, ...more,
})
const lots = (answer: ReturnType<typeof nextAdd>) => (answer.answer.size.state === 'sized' ? answer.answer.size.volume_lots_hundredths : answer.answer.size.state)

describe('the worked example, with no commission known — 1.00 / 0.62 / 0.50 lot', () => {
  it('leg 1: 1,000.00 at a 10.00 stop from the Ask', () => {
    const answer = ask()
    expect(answer).toMatchObject({ entry_scaled: 415_000, stop_scaled: 414_000, answer: { leg: 1, allowed_minor: 100_000 } })
    expect(lots(answer)).toBe(100)
  })

  it('leg 2: 500.00 at 8.00', () => {
    const answer = ask({ sizing: sizingOf([pyramid(1, [FIRST])]), quote: { bid_scaled: 416_970, ask_scaled: 417_000 }, distanceScaled: 800 })
    expect(answer).toMatchObject({ stop_scaled: 416_200, answer: { leg: 2, allowed_minor: 50_000 }, breakEven: { state: 'all' }, maxAdds: false })
    expect(lots(answer)).toBe(62)
  })

  it('leg 3: 250.00 at 5.00', () => {
    const answer = ask({ sizing: sizingOf([pyramid(2, [FIRST, SECOND])]), quote: { bid_scaled: 418_970, ask_scaled: 419_000 }, distanceScaled: 500 })
    expect(answer).toMatchObject({ answer: { leg: 3, allowed_minor: 25_000 } })
    expect(lots(answer)).toBe(50)
  })
})

describe('the same legs at 7.00 a lot a side — 0.98 / 0.61 / 0.48 lot', () => {
  it('reserves both commissions', () => {
    expect(lots(ask({ sizing: sizingOf([], PAID) }))).toBe(98)
    expect(lots(ask({ sizing: sizingOf([pyramid(1, [FIRST])], PAID), quote: { bid_scaled: 416_970, ask_scaled: 417_000 }, distanceScaled: 800 }))).toBe(61)
    expect(lots(ask({ sizing: sizingOf([pyramid(2, [FIRST, SECOND])], PAID), quote: { bid_scaled: 418_970, ask_scaled: 419_000 }, distanceScaled: 500 }))).toBe(48)
  })
})

describe('a short, mirrored', () => {
  it('enters on the Bid with the stop above it, and sizes leg 2 the same', () => {
    const answer = ask({
      direction: 'SHORT', sizing: sizingOf([pyramid(1, [FIRST], [], 'SHORT')], PAID), quote: { bid_scaled: 417_000, ask_scaled: 417_030 }, distanceScaled: 800,
    })
    expect(answer).toMatchObject({ entry_scaled: 417_000, stop_scaled: 417_800, answer: { leg: 2 } })
    expect(lots(answer)).toBe(61)
  })
})

describe('B6, the maximum, and the minimum volume', () => {
  it('names the leg not yet at break-even, and sizes nothing beside it', () => {
    const answer = ask({ sizing: sizingOf([pyramid(2, [FIRST, SECOND], [2])]) })
    expect(answer.breakEven).toEqual({ state: 'not-yet', legs: [2], unnumbered: false })
    expect(answer.blocked).toEqual([])
    expect(answer.answer.size.state).not.toBe('sized')
  })

  it('says a leg at risk the deals do not number, beside the ones they do', () => {
    const sizing = sizingOf([{ ...pyramid(2, [FIRST, SECOND], [1]), at_risk: 2 }])
    expect(ask({ sizing }).breakEven).toEqual({ state: 'not-yet', legs: [1], unnumbered: true })
  })

  it('says the adds are done once max_adds legs were added — and not one leg earlier', () => {
    expect(ask({ sizing: sizingOf([pyramid(2, [FIRST, SECOND])]) }).maxAdds).toBe(false)
    const done = ask({ sizing: sizingOf([pyramid(3, [FIRST, SECOND, { allowed_risk_minor: 25_000, room_before_minor: 200_000 }])]) })
    expect(done).toMatchObject({ maxAdds: true, blocked: [] })
  })

  it('says an add is not possible when the lots at this distance fall below the minimum', () => {
    const answer = ask({ sizing: sizingOf([pyramid(2, [FIRST, SECOND])]), distanceScaled: 300_000 })
    expect(answer).toMatchObject({ belowMin: true, blocked: [] })
  })

  it('keeps the panel’s own reasons — the profit lock — for the panel’s words', () => {
    const answer = ask({ budget: { ...BUDGET, lock: { state: 'active', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } } } })
    expect(answer.blocked).toEqual(['profit-lock'])
  })

  it('sizes nothing without a quote or a distance', () => {
    expect(ask({ quote: null })).toMatchObject({ entry_scaled: null, stop_scaled: null, answer: { size: { state: 'waiting' } } })
    expect(ask({ distanceScaled: null }).answer.size).toEqual({ state: 'waiting' })
    expect(ask({ distanceScaled: 0 }).stop_scaled).toBeNull()
  })
})

/** PROP-1 (D-649): «افزودن بعدی» is the panel's answer, so the open-risk limit caps it the same way — no second formula. */
describe('the next add under the open-risk limit', () => {
  it('holds the lots to the room left under the limit, and says when it holds none', () => {
    const prop = (open_risk_minor: number) => ({
      basis: 'balance_sod' as const, basis_minor: 10_000_000, floating: null, floating_minor: 0,
      open_risk: { limit_bp: 200, limit_minor: 200_000, used: { state: 'known' as const, open_risk_minor } },
    })
    const capped = ask({ prop: prop(195_000) })
    expect(capped.answer.open_risk_cap).toEqual({ room_minor: 5_000, volume_lots_hundredths: 5 })
    expect(lots(capped)).toBe(5)
    expect(ask({ prop: prop(199_500) }).blocked).toContain('open-risk-full')
  })
})

