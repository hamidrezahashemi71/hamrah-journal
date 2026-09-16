/** `100` is 1.00 R — the scale `plannedRrHundredths` returns. */
const ONE_R = 100

/** 100.00% in basis points, times 1.00 R in hundredths: a constant, far inside the exact integers. */
const ONE_HUNDRED_PERCENT_TIMES_ONE_R = 10_000 * ONE_R

/**
 * **The win rate a plan needs to break even**, in basis points: `p = 1 / (1 + R)` — audit §1.5 (14, D-203).
 *
 * It takes the R:R **as printed** (`plannedRrHundredths`), for the reason `position-checks.ts` judges the printed
 * figure: a percentage worked from a more precise ratio than the one beside it can disagree with the screen.
 *
 * **Before costs.** With a cost of `c` R per trade it is `(1 + c) / (1 + R)`, and costs are not stored yet — so the
 * form says "before costs" once, in the hint, and every plan card shows the plain figure.
 *
 * `null` for no ratio, and for a ratio of zero or below: a target at the entry would read 100%, which is not a win
 * rate anybody can act on — it is a plan with no reward.
 */
export function breakEvenBp(rrHundredths: number | null): number | null {
  if (rrHundredths === null || rrHundredths <= 0) return null
  return Math.round(ONE_HUNDRED_PERCENT_TIMES_ONE_R / (ONE_R + rrHundredths))
}
