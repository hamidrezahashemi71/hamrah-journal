import type { InstrumentSpec } from '../risk.ts'
import type { Direction } from '../schemas/primitives.ts'
import { floorDiv } from '../sp2l/params.ts'
import { BP, exact, HUNDREDTHS, roundHalfAway, SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'
import { legNetMinor, type Spread, type Walk } from './walk.ts'

/**
 * **The declared candidate's account rules — one copy, for `runEdge` and the shadow outcomes** (SIG-C, D-886; extracted for
 * SIG-C-SHADOW, D-951, so a shadow row is judged by the very functions the weekly run uses). Pure, whole numbers.
 */

/**
 * Leg 1's lots: ⌊1 % of the day's opening balance ÷ (risk × contract)⌋ to the lot step, straight from the balance — the
 * script floors its unrounded float, so no rounded budget comes between. Below `min_lot` the hit is not taken.
 */
export function candidateLots(dayOpenMinor: number, riskScaled: number, instrument: InstrumentSpec, rules: Signal1Pyramid = SIGNAL1_PYRAMID): number {
  const numerator = exact(dayOpenMinor * rules.riskBp * instrument.price_scale * HUNDREDTHS, 'lots numerator')
  return toStep(floorDiv(numerator, exact(BP * riskScaled * instrument.value_per_unit_minor, 'lots divisor')), instrument)
}

/** Leg 2's lots: ⌊leg 1 × ½⌋ to the lot step (`ADD` 0.5). Leg 2 is placed only when they reach `min_lot`. */
export const addLots = (lots: number, instrument: InstrumentSpec, rules: Signal1Pyramid = SIGNAL1_PYRAMID): number =>
  toStep(floorDiv(lots * rules.addFraction.num, rules.addFraction.den), instrument)

/** No new trade once the day's realised net is −2 % of its opening balance or worse — on the unrounded loss. */
export const dayStopped = (dayNetMinor: number, dayOpenMinor: number, rules: Signal1Pyramid = SIGNAL1_PYRAMID): boolean =>
  dayNetMinor * BP <= -dayOpenMinor * rules.dayStopBp

/** R = net ÷ 1 % of the day's opening balance, hundredths, half away from zero. */
export const rOfNet = (netMinor: number, dayOpenMinor: number, rules: Signal1Pyramid = SIGNAL1_PYRAMID): number =>
  roundHalfAway(exact(netMinor * HUNDREDTHS * BP, 'R numerator'), exact(dayOpenMinor * rules.riskBp, 'R divisor'))

export interface WalkMoney {
  readonly instrument: InstrumentSpec
  readonly side: Direction
  readonly lots: number
  readonly lots2: number
  readonly spread: Spread
}

/** A finished walk's net: leg 1 from its entry, plus leg 2 from its add when it was placed — each `legNetMinor`. */
export function walkNetMinor(walk: Extract<Walk, { state: 'done' }>, { instrument, side, lots, lots2, spread }: WalkMoney, rules: Signal1Pyramid = SIGNAL1_PYRAMID): number {
  const leg = (entry: number, exit: number, volume: number): number =>
    legNetMinor({ instrument, side, entry_scaled: entry, exit_scaled: exit, lots_hundredths: volume, spread }, rules)
  return leg(walk.entry_scaled, walk.exit_scaled, lots) + (walk.leg2 === null ? 0 : leg(walk.leg2.entry_scaled, walk.leg2.exit_scaled, lots2))
}

const toStep = (hundredths: number, instrument: InstrumentSpec): number => floorDiv(hundredths, instrument.lot_step) * instrument.lot_step
