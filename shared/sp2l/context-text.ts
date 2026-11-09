import { formatScaled } from '../price.ts'

/**
 * **The 09:30 context's two figures as text** (SIG-A item 1, D-855) — the ratio to hundredths and the move to tenths,
 * Latin digits (P1). One place for every reader: CTX-1's proposal line and the prep card (PREP-1), so SIG-A's row and
 * the indicator's are written alike and can be compared by eye. Moved here from `client/features/day-context/` (PREP-1).
 */

/** Ten-thousandths to hundredths, a half away from zero: 7712 → "0.77", −8210 → "-0.82". */
export function ratioText(ratioBp: number): string {
  return formatScaled(Math.sign(ratioBp) * Math.round(Math.abs(ratioBp) / 100), 100)
}

/** Hundredths to tenths: 1190 → "11.9". */
export function moveText(moveAtrHundredths: number): string {
  return formatScaled(Math.round(moveAtrHundredths / 10), 10)
}
