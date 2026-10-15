import type { TradeExcursion } from '../../../../../../shared/excursion.ts'
import { formatScaled } from '../../../../../../shared/price.ts'
import { formatRr } from '../../../risk/format.ts'

/**
 * **How far the trade went for him and against him, as the outcome line prints it** (EXIT-PRICE part 2, D-476).
 *
 * `+1.54R` and `−0.61R` when the trade has a stop when set; the same two as price moves, `+7.68` and `−3.07`, when it
 * has none — a move is still true without a stop, and an R is not. A real minus sign, as the R beside it uses, and no
 * sign on a move of exactly nothing. Numerals stay Latin in both languages.
 *
 * The exit efficiency is whole percent: it is a ratio of two price moves that were themselves read to the minute, and
 * a second decimal would claim a precision the bars do not have.
 */
const R = 'R'
const BP_PER_PERCENT = 100

const signed = (value: number, magnitude: string): string => `${value < 0 ? '−' : value > 0 ? '+' : ''}${magnitude}`

/** Hundredths of R as the outcome line prints them — `+0.37R`, `−1.20R`, `0.00R` — shared by the stop history (STOP-HIST-1). */
export const signedR = (hundredths: number): string => signed(hundredths, `${formatRr(Math.abs(hundredths))}${R}`)

export interface ExcursionTexts {
  readonly mfe: string
  readonly mae: string
  /** Null when the trade never went his way: there is no move to have kept a share of. */
  readonly efficiency: string | null
}

export function excursionTexts(excursion: TradeExcursion, priceScale: number): ExcursionTexts {
  const { mfe_r_hundredths: mfeR, mae_r_hundredths: maeR, exit_efficiency_bp: efficiencyBp } = excursion
  const move = (moveScaled: number, r: number | null): string =>
    r === null ? signed(moveScaled, formatScaled(Math.abs(moveScaled), priceScale)) : signedR(r)
  return {
    mfe: move(excursion.mfe_move_scaled, mfeR),
    mae: move(excursion.mae_move_scaled, maeR),
    efficiency: efficiencyBp === null ? null : wholePercent(efficiencyBp),
  }
}

/** `3906` basis points is `39%`; `−25000` is `−250%`. Rounded half away from zero, and never `−0%`. */
function wholePercent(efficiencyBp: number): string {
  const percent = Math.round(Math.abs(efficiencyBp) / BP_PER_PERCENT)
  return `${efficiencyBp < 0 && percent !== 0 ? '−' : ''}${String(percent)}%`
}
