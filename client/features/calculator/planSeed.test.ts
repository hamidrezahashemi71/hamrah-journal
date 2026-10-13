import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { InstrumentSpec } from '../../../shared/risk.ts'
import { openingDraft } from '../cards/risk/draftFrom.ts'
import { applyEdit, derive, initialDraft, type RiskContext, type RiskDraft } from '../cards/risk/recompute.ts'
import { planSeedOf } from './planSeed.ts'

/**
 * **What "Create #plan from this calculation" hands the plan form** (PLAN-1). Figures worked by hand.
 *
 * The same sell on two brokers, because a seed is integers at the account's own scale and must stay so:
 *
 * | account | decimals | scale | entry 4150.00 | stop 4156.00 | target 4138.00 | $ per 1.00 per lot |
 * |---|---|---|---|---|---|---|
 * | Alpari | 2 | 100 | 415000 | 415600 | 413800 | 100.00 |
 * | FeneFX | 3 | 1000 | 4150000 | 4156000 | 4138000 | 100.00 |
 *
 * 1.00% of $100,000.00 is $1,000.00; the stop is 6.00 away, so one lot risks $600.00 and the size is
 * floor(1000 / 600 × 100) = 166 hundredths = 1.66 lots, risking 1.66 × 600 = $996.00 — on either broker.
 *
 * Red-proofs, each a mutation of `planSeed.ts` run against this file alone, each red: the percentage carried into the
 * seed; the volume left out; the direction left out; the target dropped; a seed made with no symbol; with no size;
 * with the stop on the winning side of the entry; with no instrument to price with.
 */
const ALPARI: InstrumentSpec = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const FENEFX: InstrumentSpec = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const HUNDRED_THOUSAND = 10_000_000

/** A sell typed the way he types it: side, entry, stop, target — the size is the calculator's answer. */
function calculated(context: RiskContext, entry: number, stop: number, target: number): RiskDraft {
  let draft = initialDraft('SHORT')
  draft = applyEdit(draft, { field: 'ENTRY', entryScaled: entry }, context)
  draft = applyEdit(draft, { field: 'STOP', stopScaled: stop }, context)
  return applyEdit(draft, { field: 'TARGET', targetScaled: target }, context)
}

describe('planSeedOf', () => {
  const alpari: RiskContext = { instrument: ALPARI, balanceMinor: HUNDRED_THOUSAND }
  const draft = calculated(alpari, 415_000, 415_600, 413_800)

  it('carries the symbol, the side, the three prices and the lots — exactly the six, at the account’s own scale', () => {
    expect(draft.volumeLotsHundredths).toBe(166)
    expect(planSeedOf({ symbol: 'XAUUSD', draft, derived: derive(draft, alpari) })).toEqual({
      symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 415_600, target_price_scaled: 413_800, volume_lots_hundredths: 166,
    })
  })

  it('carries a three-decimal symbol’s prices as that scale’s integers, and the same lots for the same money', () => {
    const fenefx: RiskContext = { instrument: FENEFX, balanceMinor: HUNDRED_THOUSAND }
    const three = calculated(fenefx, 4_150_000, 4_156_000, 4_138_000)
    expect(planSeedOf({ symbol: 'XAUUSD', draft: three, derived: derive(three, fenefx) })).toEqual({
      symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 4_150_000, stop_price_scaled: 4_156_000, target_price_scaled: 4_138_000, volume_lots_hundredths: 166,
    })
    // 4150.005 exists only at three decimals: carried as the integer it is, never rounded to a cent.
    const fine = calculated(fenefx, 4_150_005, 4_156_005, 4_138_000)
    expect(planSeedOf({ symbol: 'XAUUSD', draft: fine, derived: derive(fine, fenefx) })).toMatchObject({ entry_price_scaled: 4_150_005, stop_price_scaled: 4_156_005 })
  })

  it('never carries the percentage, the risk amount or the account size: the plan is measured on the journal’s balance', () => {
    const seed = planSeedOf({ symbol: 'XAUUSD', draft, derived: derive(draft, alpari) })
    expect(Object.keys(seed ?? {}).sort()).toEqual(['direction', 'entry_price_scaled', 'stop_price_scaled', 'symbol', 'target_price_scaled', 'volume_lots_hundredths'])
  })

  /**
   * The whole reason the volume is carried and the percentage is not. The calculator was a what-if at $100,000; the
   * journal's balance is $50,000. The plan form opens the seed against $50,000 and says what 1.66 lots really risks
   * there: $996.00 of $50,000.00 = 1.99% (199 bp, 1.992 rounded down to the basis point) — not the 1.00% he asked the calculator for.
   */
  it('lets the plan form work the percentage out against the real balance, as a recorded trade’s is', () => {
    const seed = planSeedOf({ symbol: 'XAUUSD', draft, derived: derive(draft, alpari) })
    const journal: RiskContext = { instrument: ALPARI, balanceMinor: 5_000_000 }
    const opened = openingDraft(seed ?? undefined, journal)

    expect(opened).toMatchObject({ direction: 'SHORT', entryScaled: 415_000, stopScaled: 415_600, targetScaled: 413_800, volumeLotsHundredths: 166 })
    expect(derive(opened, journal)).toMatchObject({ riskActualMinor: 99_600, riskActualPctBp: 199, rrHundredths: 200, refusal: null })
    // And on the balance the calculator itself used, the form shows the calculator's own figures.
    expect(derive(openingDraft(seed ?? undefined, alpari), alpari)).toEqual(derive(draft, alpari))
  })

  it('is a seed the plan kind’s own schema takes as it is', () => {
    const seed = planSeedOf({ symbol: 'XAUUSD', draft, derived: derive(draft, alpari) })
    expect(CARD_KINDS.PLAN.schema.safeParse({ body: '', timeframe: null, ...seed }).success).toBe(true)
  })

  it('carries a calculation with no target as a plan with no target', () => {
    const untargeted: RiskDraft = { ...draft, targetScaled: null }
    expect(planSeedOf({ symbol: 'XAUUSD', draft: untargeted, derived: derive(untargeted, alpari) })).toMatchObject({ target_price_scaled: null, volume_lots_hundredths: 166 })
  })

  it.each([
    ['no symbol picked', { symbol: null }, {}],
    ['no entry', { symbol: 'XAUUSD' }, { entryScaled: null }],
    ['no stop', { symbol: 'XAUUSD' }, { stopScaled: null }],
    ['no size', { symbol: 'XAUUSD' }, { volumeLotsHundredths: null }],
  ] as const)('is nothing with %s — there is no plan to make from half a calculation', (_label, picked, missing) => {
    const partial: RiskDraft = { ...draft, ...missing }
    expect(planSeedOf({ symbol: picked.symbol, draft: partial, derived: derive(partial, alpari) })).toBeNull()
  })

  it('is nothing with no instrument to price with, and with a stop at the entry itself', () => {
    expect(planSeedOf({ symbol: 'XAUUSD', draft, derived: null })).toBeNull()
    // A size left over from before the stop was moved onto the entry: priced as nothing risked, and not a plan.
    const noDistance: RiskDraft = { ...draft, stopScaled: draft.entryScaled }
    expect(planSeedOf({ symbol: 'XAUUSD', draft: noDistance, derived: derive(noDistance, alpari) })).toBeNull()
  })

  /**
   * A sell's stop BELOW its entry is priced without complaint — the distance is a distance — and the row then refuses
   * it (`assertStopOnLosingSide`). So this asks the row's own question first, in both directions.
   */
  it('is nothing with the stop on the winning side of the entry, whichever way the trade faces', () => {
    const sellBelow: RiskDraft = { ...draft, stopScaled: 414_000 }
    expect(derive(sellBelow, alpari).refusal).toBeNull()
    expect(planSeedOf({ symbol: 'XAUUSD', draft: sellBelow, derived: derive(sellBelow, alpari) })).toBeNull()

    const buyAbove: RiskDraft = { ...draft, direction: 'LONG' } // entry 4150.00, stop 4156.00
    expect(planSeedOf({ symbol: 'XAUUSD', draft: buyAbove, derived: derive(buyAbove, alpari) })).toBeNull()
    const buyBelow: RiskDraft = { ...draft, direction: 'LONG', stopScaled: 414_400 }
    expect(planSeedOf({ symbol: 'XAUUSD', draft: buyBelow, derived: derive(buyBelow, alpari) })).toMatchObject({ direction: 'LONG', stop_price_scaled: 414_400 })
  })
})
