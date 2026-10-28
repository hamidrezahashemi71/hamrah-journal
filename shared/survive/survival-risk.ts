import { riskBudgetMinor } from '../risk.ts'

/**
 * **R32 — «سقف ریسک بقا»: the risk per trade the strategy's own worst drawdown allows** (SURVIVE-1, Toma point 2–3;
 * D-777). Size so that the backtest's worst run of losses, deepened by a safety factor, still fits under the prop's
 * total limit:
 *
 *   survival risk % = total limit % / (worst drawdown in R × safety)
 *
 * In integers: basis points, and the R and the factor in hundredths — so `total_bp × 10 000 / (dd × safety)`, **rounded
 * half up to a whole basis point**. That one integer is the cap, the label and every comparison (D-777): his own
 * figures — 12 % / (11 R × 1.5) = 72.73 bp — give 73, the «0.73 %» he set his risk per trade to, and a risk of 73 is
 * then not "above" it. The safety factor is the margin; a second rounding would only hide the figure he reads.
 *
 * Null when either is off: no total limit, or no worst drawdown entered — then R32 says nothing at all.
 */
export function survivalRiskBp(totalDdBp: number | null, worstDdRHundredths: number | null, safetyHundredths: number): number | null {
  if (totalDdBp === null || worstDdRHundredths === null || worstDdRHundredths <= 0 || safetyHundredths <= 0) return null
  const numerator = totalDdBp * 10_000
  const denominator = worstDdRHundredths * safetyHundredths
  return Math.floor((2 * numerator + denominator) / (2 * denominator))
}

/** R32 in money: the survival risk of a balance, worked as every other percentage of it is (`riskBudgetMinor`). */
export const survivalRiskMinor = (survivalBp: number, balanceMinor: number): number => riskBudgetMinor(survivalBp, balanceMinor)
