import { decimalProblem, parsePriceToScaled } from '../../../../shared/price.ts'
import { K_HUNDREDTHS_MAX, K_HUNDREDTHS_MIN } from '../../../../shared/schemas/plan-sources.ts'

/** «قواعد پلن»'s box: `1.50` → 150 — a multiple of ATR between 0.10 and 5.00 in whole hundredths, or null (PLAN-3). */
export function factorOf(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(trimmed) || decimalProblem(trimmed, 100) !== null) return null
  const hundredths = parsePriceToScaled(trimmed, 100)
  return hundredths >= K_HUNDREDTHS_MIN && hundredths <= K_HUNDREDTHS_MAX ? hundredths : null
}
