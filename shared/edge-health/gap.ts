import type { InstrumentSpec } from '../risk.ts'
import type { Direction } from '../schemas/primitives.ts'
import { HUNDREDTHS, roundHalfAway, SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'
import { legNetMinor, type LegExit, type Spread } from './walk.ts'

/**
 * **The execution gap of one taken signal — the only place it is computed** (the owner's plan-mode ruling R3 of
 * 2026-11-02; SIG-C item 2, D-887). Pure, whole numbers; the table's CHECKs hold `gap = real − bt` again.
 *
 * Both sides are measured on the SIGNAL's own 1R (|E1 − SL|) and on leg 1 alone, so the gap is execution only — his
 * size, his own stop and a leg 2 change nothing in it:
 *
 *   real R = (his average exit − his fill) × side ÷ 1R        bt R = (the walk's leg-1 exit − E1) × side ÷ 1R
 *
 * each in hundredths, half away from zero. An E1 the backtest never filled has no trade: its R is 0, and his whole R is
 * the gap. **The dollars beside it (R5)**: his net (commission and swap in, `tradeOutcome`'s) − the backtest's leg 1 at
 * HIS volume with the reference's costs, so the money gap is in his size.
 */

export type BacktestOutcome = LegExit | 'UNFILLED'

export interface GapInput {
  readonly instrument: InstrumentSpec
  readonly side: Direction
  readonly e1_scaled: number
  readonly sl_scaled: number
  /** The walk's leg 1 — null when its limit never filled. */
  readonly backtest: { readonly exit_scaled: number } | null
  readonly real: { readonly fill_scaled: number; readonly exit_scaled: number; readonly net_minor: number; readonly volume_lots_hundredths: number }
  readonly spread: Spread
}

export interface Gap {
  readonly real_r_hundredths: number
  readonly bt_r_hundredths: number
  readonly gap_r_hundredths: number
  readonly real_net_minor: number
  readonly bt_net_minor: number
  readonly gap_minor: number
}

export function gapOf({ instrument, side, e1_scaled, sl_scaled, backtest, real, spread }: GapInput, rules: Signal1Pyramid = SIGNAL1_PYRAMID): Gap {
  const oneR = Math.abs(e1_scaled - sl_scaled)
  if (oneR === 0) throw new Error('a signal with no distance to its stop has no R')
  const sign = side === 'LONG' ? 1 : -1
  const inR = (from: number, to: number): number => roundHalfAway((to - from) * sign * HUNDREDTHS, oneR)
  const real_r_hundredths = inR(real.fill_scaled, real.exit_scaled)
  const bt_r_hundredths = backtest === null ? 0 : inR(e1_scaled, backtest.exit_scaled)
  const bt_net_minor = backtest === null ? 0 : legNetMinor({
    instrument, side, entry_scaled: e1_scaled, exit_scaled: backtest.exit_scaled, lots_hundredths: real.volume_lots_hundredths, spread,
  }, rules)
  return {
    real_r_hundredths,
    bt_r_hundredths,
    gap_r_hundredths: real_r_hundredths - bt_r_hundredths,
    real_net_minor: real.net_minor,
    bt_net_minor,
    gap_minor: real.net_minor - bt_net_minor,
  }
}
