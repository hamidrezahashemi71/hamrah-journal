import { describe, expect, it } from 'vitest'

import type { PropFigures } from '../../../shared/live-guard/prop.ts'
import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { sizingAnswer, type SizingInput } from './sizingAnswer.ts'

/**
 * **The sizing panel's answer** (5L-B2; Addendum B §6), on the addendum's own account and its worked example:
 *
 *   balance at day start 100,000.00     budget 2,000.00     per-trade risk 1,000.00     minimum R:R 2.00
 *   XAUUSD 100.00 per 1.00 of price per 1.00 lot, step and minimum 0.01 lot
 *
 *   leg 1   room 2,000.00 → 1,000.00 allowed, q 0.50; a 10.00 stop → 0.98 lot, risking 980.00
 *   leg 2   500.00 allowed; an 8.00 stop → 0.61 lot, risking 488.00
 *   leg 3   250.00 allowed; a 5.00 stop → 0.48 lot
 *
 * The lots reserve both commissions (D-421), at the 7.00 per 1.00 lot the symbol's newest opening deal paid — worked in
 * `budget.test.ts`. A symbol with no such deal is sized on the distance alone, and the answer says so.
 *
 * Red-proofs, each run against this file alone (eleven): a size shown beside "no entry"; an add allowed with an earlier
 * leg at risk; the adds' maximum off by one; the profit lock not a reason; the per-trade risk not holding a first leg;
 * q taken from the room now once a pyramid has its first leg; the R:R flag raised on an add; the SP2L tick silencing
 * the flag instead of re-wording it; a stop on the wrong side sized; an unknown risk used sized as nothing used; the
 * other side's pyramid taken for this entry's — each turned a case below red.
 */
const GOLD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

const budgetOf = (used_minor: number, lock: 'waiting' | 'active' = 'waiting'): BudgetStatus => ({
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: used_minor, used_minor },
  lock: { state: lock, trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } },
})
const sizingOf = (pyramids: SizingStatus['pyramids'] = [], more: Partial<SizingStatus> = {}): SizingStatus =>
  ({ per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids, lock_stops: null, commissions: {}, ...more })
const pyramid = (legs: number | null, at_risk: number, earlier: SizingStatus['pyramids'][number]['earlier']): SizingStatus['pyramids'][number] =>
  ({ symbol: 'XAUUSD', direction: 'LONG', legs, at_risk, at_risk_legs: Array.from({ length: at_risk }, (_, index) => index + 1), earlier })
/** The symbol's newest opening deal paid 7.00 for 1.00 lot. */
const PAID = { commissions: { XAUUSD: { paid_minor: 700, volume_lots_hundredths: 100 } } }
const FIRST = { allowed_risk_minor: 100_000, room_before_minor: 200_000 }
const SECOND = { allowed_risk_minor: 50_000, room_before_minor: 200_000 }

const ask = (more: Partial<SizingInput> = {}) => sizingAnswer({
  budget: budgetOf(0), sizing: sizingOf(), symbol: 'XAUUSD', direction: 'LONG', instrument: GOLD,
  entryScaled: 415_000, stopScaled: 414_000, targetScaled: null, fixedExitPlan: false, setupRrMinHundredths: null, weightBp: 10_000, prop: null, ...more,
})

describe('the addendum’s worked example, as the panel answers it', () => {
  it('leg 1 — 1,000.00 allowed, q 0.50, and a 10.00 stop sizes 0.98 lot', () => {
    expect(ask({ sizing: sizingOf([], PAID) })).toEqual({
      leg: 1, room_minor: 200_000, allowed_minor: 100_000, q_hundredths: 50, blocked: [],
      size: { state: 'sized', volume_lots_hundredths: 98, risk_minor: 98_000, cost_known: true }, rr_hundredths: null, rr: null,
      rr_min: { hundredths: 200, source: 'account' }, open_risk_cap: null,
    })
  })

  it('leg 2 — 500.00 allowed once leg 1 is at break-even, and an 8.00 stop sizes 0.61 lot risking 488.00', () => {
    const answer = ask({ sizing: sizingOf([pyramid(1, 0, [FIRST])], PAID), entryScaled: 417_000, stopScaled: 416_200 })
    expect(answer).toMatchObject({ leg: 2, allowed_minor: 50_000, q_hundredths: 50, blocked: [], size: { state: 'sized', volume_lots_hundredths: 61, risk_minor: 48_800 } })
  })

  it('leg 3 — 250.00 allowed, and a 5.00 stop sizes 0.48 lot', () => {
    const answer = ask({ sizing: sizingOf([pyramid(2, 0, [FIRST, SECOND])], PAID), entryScaled: 419_000, stopScaled: 418_500 })
    expect(answer).toMatchObject({ leg: 3, allowed_minor: 25_000, blocked: [], size: { state: 'sized', volume_lots_hundredths: 48, risk_minor: 24_000 } })
  })

  it('sizes a symbol with no opening deal on the distance alone — the addendum’s own 1.00 lot — and says the commission is not known', () => {
    expect(ask().size).toEqual({ state: 'sized', volume_lots_hundredths: 100, risk_minor: 100_000, cost_known: false })
    expect(ask({ sizing: sizingOf([], { commissions: { US30: { paid_minor: 700, volume_lots_hundredths: 100 } } }) }).size).toMatchObject({ volume_lots_hundredths: 100, cost_known: false })
  })

  it('the alternative — after a 1,000.00 stop-out, 1,000.00 is left and a new first leg may risk 500.00', () => {
    expect(ask({ budget: budgetOf(100_000) })).toMatchObject({ leg: 1, room_minor: 100_000, allowed_minor: 50_000, q_hundredths: 50, size: { state: 'sized', volume_lots_hundredths: 50 } })
  })

  /** Leg 1 was sized at 500.00 in 1,000.00 of room: q stays 0.50 though the room is back at 2,000.00. */
  it('keeps the pyramid’s own q, from the room its first leg was sized in', () => {
    const answer = ask({ sizing: sizingOf([pyramid(1, 0, [{ allowed_risk_minor: 50_000, room_before_minor: 100_000 }])]) })
    expect(answer).toMatchObject({ leg: 2, allowed_minor: 25_000, q_hundredths: 50 })
  })

  /** A per-trade risk of 300.00 is under half the room: it holds the first leg, and q = 1 − 300 / 2,000 = 0.85. */
  it('holds a first leg by the per-trade risk when that is the smaller, and by half the room alone when the account has none', () => {
    expect(ask({ sizing: sizingOf([], { per_trade_minor: 30_000 }) })).toMatchObject({ allowed_minor: 30_000, q_hundredths: 85, size: { state: 'sized', volume_lots_hundredths: 30 } })
    expect(ask({ sizing: sizingOf([], { per_trade_minor: null }) })).toMatchObject({ allowed_minor: 100_000, q_hundredths: 50 })
  })

  it('judges a short by the same rule, and keeps the other side’s pyramid out of it', () => {
    const answer = ask({ direction: 'SHORT', stopScaled: 416_000, sizing: sizingOf([pyramid(2, 1, [FIRST, SECOND])]) })
    expect(answer).toMatchObject({ leg: 1, blocked: [], size: { state: 'sized', volume_lots_hundredths: 100 } })
  })
})

describe('why an entry is not allowed', () => {
  it('says the budget is used up, and shows no size beside it', () => {
    expect(ask({ budget: budgetOf(200_000) })).toMatchObject({ room_minor: 0, blocked: ['budget-exhausted'], size: { state: 'waiting' } })
    expect(ask({ budget: budgetOf(250_000) })).toMatchObject({ room_minor: -50_000, blocked: ['budget-exhausted'] })
  })

  it('says an earlier leg is not at break-even (B6)', () => {
    expect(ask({ sizing: sizingOf([pyramid(1, 1, [FIRST])]) })).toMatchObject({ leg: 2, blocked: ['earlier-leg'], size: { state: 'waiting' } })
  })

  it('says the adds are at their maximum: with 2, the third leg is allowed and the fourth is not (B8)', () => {
    const three = pyramid(3, 0, [FIRST, SECOND, { allowed_risk_minor: 25_000, room_before_minor: 200_000 }])
    expect(ask({ sizing: sizingOf([pyramid(2, 0, [FIRST, SECOND])]) }).blocked).toEqual([])
    expect(ask({ sizing: sizingOf([three]) })).toMatchObject({ leg: 4, blocked: ['max-adds'] })
    expect(ask({ sizing: sizingOf([three], { max_adds: null }) }).blocked).toEqual([])
    expect(ask({ sizing: sizingOf([pyramid(1, 0, [FIRST])], { max_adds: 0 }) }).blocked).toEqual(['max-adds'])
  })

  it('says the profit lock is on (B3) — for a first leg as for an add', () => {
    expect(ask({ budget: budgetOf(0, 'active') })).toMatchObject({ blocked: ['profit-lock'], size: { state: 'waiting' } })
  })

  it('says every reason that holds, not only the first', () => {
    const answer = ask({ budget: budgetOf(200_000, 'active'), sizing: sizingOf([pyramid(3, 2, [FIRST, SECOND, SECOND])]) })
    expect(answer.blocked).toEqual(['budget-exhausted', 'profit-lock', 'earlier-leg', 'max-adds'])
  })

  it('says what is missing rather than sizing across it: no budget, an unknown risk used, an unknown pyramid, an unrecorded leg', () => {
    expect(ask({ budget: null })).toMatchObject({ room_minor: null, allowed_minor: null, blocked: ['no-budget'], size: { state: 'waiting' } })
    expect(ask({ budget: { ...budgetOf(0), budget_minor: null } }).blocked).toEqual(['no-budget'])
    const unknown: BudgetStatus = { ...budgetOf(0), used: { state: 'unknown', reason: 'no-stop' } }
    expect(ask({ budget: unknown })).toMatchObject({ room_minor: null, blocked: ['risk-unknown'], size: { state: 'waiting' } })
    expect(ask({ sizing: sizingOf([pyramid(null, 0, [])]) })).toMatchObject({ leg: null, allowed_minor: null, blocked: ['pyramid-unknown'] })
    expect(ask({ sizing: sizingOf([pyramid(1, 0, [null])]) })).toMatchObject({ leg: 2, allowed_minor: null, q_hundredths: null, blocked: ['allowed-unknown'] })
  })
})

describe('the size', () => {
  it('waits for an entry and a stop, and for an instrument the journal has', () => {
    expect(ask({ entryScaled: null }).size).toEqual({ state: 'waiting' })
    expect(ask({ stopScaled: null }).size).toEqual({ state: 'waiting' })
    expect(ask({ instrument: null }).size).toEqual({ state: 'waiting' })
  })

  it('refuses a stop that is not on the losing side of the entry', () => {
    expect(ask({ stopScaled: 416_000 }).size).toEqual({ state: 'stop-side' })
    expect(ask({ stopScaled: 415_000 }).size).toEqual({ state: 'stop-side' })
    expect(ask({ direction: 'SHORT', stopScaled: 414_000 }).size).toEqual({ state: 'stop-side' })
  })

  /** 5.00 left of the budget: a first leg may risk 2.50, which at a 10.00 stop is 0.0025 lot — under the 0.01 minimum. */
  it('says the entry is not possible at this stop distance when the size is below the minimum volume', () => {
    expect(ask({ budget: budgetOf(199_500) })).toMatchObject({ allowed_minor: 250, blocked: [], size: { state: 'too-small' } })
  })

  it('floors the lots to the step: 599.00 allowed at a 6.00 stop is 0.998 lot → 0.99', () => {
    const answer = ask({ budget: budgetOf(80_200), stopScaled: 414_400 })
    expect(answer).toMatchObject({ allowed_minor: 59_900, size: { state: 'sized', volume_lots_hundredths: 99, risk_minor: 59_400 } })
  })
})

describe('the R:R of the target he typed', () => {
  it('is the reward over the risk, and nothing at all until he types a target', () => {
    expect(ask({ targetScaled: 417_500 })).toMatchObject({ rr_hundredths: 250, rr: 'ok' })
    expect(ask()).toMatchObject({ rr_hundredths: null, rr: null })
  })

  it('flags a first leg under the account’s minimum, and one exactly at it is not under it', () => {
    expect(ask({ targetScaled: 416_500 })).toMatchObject({ rr_hundredths: 150, rr: 'below' })
    expect(ask({ targetScaled: 417_000 })).toMatchObject({ rr_hundredths: 200, rr: 'ok' })
  })

  /** SP2L v1.0 fixes its own targets (TP1 1:1): the same fact, said as information — never hidden. */
  it('says the same of a setup with its own exit plan as information, not as a warning', () => {
    expect(ask({ targetScaled: 416_000, fixedExitPlan: true })).toMatchObject({ rr_hundredths: 100, rr: 'below-fixed-plan' })
    expect(ask({ targetScaled: 417_500, fixedExitPlan: true })).toMatchObject({ rr: 'ok' })
  })

  it('does not flag an add, nor anything when the account has no minimum', () => {
    expect(ask({ sizing: sizingOf([pyramid(1, 0, [FIRST])]), targetScaled: 416_000 })).toMatchObject({ leg: 2, rr_hundredths: 100, rr: 'ok' })
    expect(ask({ sizing: sizingOf([], { rr_min_hundredths: null }), targetScaled: 416_000 })).toMatchObject({ rr: 'ok' })
  })

  it('is still said when the entry is not allowed: the figure is his target’s, not a size', () => {
    expect(ask({ budget: budgetOf(0, 'active'), targetScaled: 417_500 })).toMatchObject({ blocked: ['profit-lock'], rr_hundredths: 250 })
  })
})

/**
 * CTX-1 (D-560): the panel's w is w_ctx × w_news — 15c's halving is already in `per_trade_minor`. By hand, 1,000.00
 * allowed over a 10.00 stop is 1.00 lot; × 0.50 is 0.50 lot with no commission known. With 7.00 a lot paid the costs
 * must fit 500.00: 0.50 costs 500.00 + 2 × 3.50 = 507.00, too much; 0.49 costs 490.00 + 2 × 3.43 = 496.86 — 0.49 lot.
 */
describe('a weighted size', () => {
  it('halves the lots at a weight of 0.50, the distance alone', () => {
    expect(ask({ weightBp: 5_000 }).size).toEqual({ state: 'sized', volume_lots_hundredths: 50, risk_minor: 50_000, cost_known: false })
  })

  it('fits the commissions inside the weighted allowance, never the unweighted one', () => {
    expect(ask({ weightBp: 5_000, sizing: sizingOf([], PAID) }).size).toEqual({ state: 'sized', volume_lots_hundredths: 49, risk_minor: 49_000, cost_known: true })
  })

  it('sizes nothing while the weight is not read — the allowed risk is still said', () => {
    expect(ask({ weightBp: null })).toMatchObject({ allowed_minor: 100_000, size: { state: 'waiting' } })
  })
})

/** CTX-1 item 4: the setup version's own least R:R stands in for the account's; advisory, never a block. */
describe('the minimum R:R, by its source', () => {
  it('compares with the setup’s own minimum when the version names one', () => {
    expect(ask({ setupRrMinHundredths: 100, targetScaled: 416_000 })).toMatchObject({ rr_hundredths: 100, rr: 'ok', rr_min: { hundredths: 100, source: 'setup' } })
    expect(ask({ setupRrMinHundredths: 300, targetScaled: 417_500 })).toMatchObject({ rr_hundredths: 250, rr: 'below', rr_min: { hundredths: 300, source: 'setup' }, blocked: [] })
  })

  it('falls back to the account’s, and to none', () => {
    expect(ask({ targetScaled: 416_000 })).toMatchObject({ rr: 'below', rr_min: { hundredths: 200, source: 'account' } })
    expect(ask({ sizing: sizingOf([], { rr_min_hundredths: null }), targetScaled: 416_000 })).toMatchObject({ rr: 'ok', rr_min: null })
  })
})

/**
 * **The prop firm's open-risk limit caps the lots** (PROP-1, D-649): 2% of 100,000.00 is 2,000.00. A 10.00 stop risks
 * 10.00 per hundredth of a lot, and closing it costs 0.07 more per hundredth at the 7.00-a-lot commission — one side
 * only: the opening commission is realized at the fill, never open risk.
 */
describe('the open-risk cap', () => {
  const propOf = (open_risk_minor: number): PropFigures => ({
    basis: 'balance_sod', basis_minor: 10_000_000, floating: null, floating_minor: 0,
    open_risk: { limit_bp: 200, limit_minor: 200_000, used: { state: 'known', open_risk_minor } },
  })

  it('takes the smaller size — 500.00 of room holds 0.50 lot where the leg alone would take 1.00', () => {
    expect(ask({ prop: propOf(150_000) })).toMatchObject({
      blocked: [], open_risk_cap: { room_minor: 50_000, volume_lots_hundredths: 50 },
      size: { state: 'sized', volume_lots_hundredths: 50, risk_minor: 50_000, cost_known: false },
    })
  })

  it('reserves the closing commission alone: 504.00 of room holds 0.50 lot at one side, where two would hold 0.49', () => {
    expect(ask({ prop: propOf(149_600), sizing: sizingOf([], PAID) })).toMatchObject({
      open_risk_cap: { room_minor: 50_400, volume_lots_hundredths: 50 }, size: { state: 'sized', volume_lots_hundredths: 50, risk_minor: 50_000 },
    })
    expect(ask({ prop: propOf(150_000), sizing: sizingOf([], PAID) })).toMatchObject({ open_risk_cap: { volume_lots_hundredths: 49 }, size: { volume_lots_hundredths: 49 } })
  })

  it('is a hard ceiling, never weighted: at w 0.50 the leg takes 0.50 lot, and 400.00 of room holds 0.40 of it', () => {
    expect(ask({ prop: propOf(160_000), weightBp: 5_000 })).toMatchObject({
      open_risk_cap: { room_minor: 40_000, volume_lots_hundredths: 40 }, size: { state: 'sized', volume_lots_hundredths: 40, risk_minor: 40_000 },
    })
  })

  it('leaves the leg’s own size when the room holds more', () => {
    expect(ask({ prop: propOf(0), sizing: sizingOf([], PAID) })).toMatchObject({
      open_risk_cap: { room_minor: 200_000, volume_lots_hundredths: 198 }, size: { state: 'sized', volume_lots_hundredths: 98 },
    })
  })

  it('says an add is not possible when the room is below the minimum lot — or gone, before a stop is typed', () => {
    const below = ask({ prop: propOf(199_500) })
    expect(below.blocked).toEqual(['open-risk-full'])
    expect(below.size).toEqual({ state: 'waiting' })
    expect(below.open_risk_cap).toEqual({ room_minor: 500, volume_lots_hundredths: null })
    expect(ask({ prop: propOf(200_000), stopScaled: null }).blocked).toEqual(['open-risk-full'])
    expect(ask({ prop: propOf(260_000) }).open_risk_cap).toMatchObject({ room_minor: 0 })
  })

  it('caps nothing with the limit off, or with the open risk unknown — the budget’s own reason says that', () => {
    expect(ask({ prop: { ...propOf(0), open_risk: null } }).open_risk_cap).toBeNull()
    const unknown = ask({ prop: { ...propOf(0), open_risk: { limit_bp: 200, limit_minor: 200_000, used: { state: 'unknown', reason: 'no-stop' } } } })
    expect(unknown.open_risk_cap).toBeNull()
    expect(unknown.size).toMatchObject({ state: 'sized', volume_lots_hundredths: 100 })
  })
})

