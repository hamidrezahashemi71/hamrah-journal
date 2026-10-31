/**
 * **SP2L's parameters and the 09:30 context's — the reference scripts' numbers, as ratios** (SIG-A, D-853).
 *
 * Every threshold is a ratio of two measures of the same bars or a multiple of a volatility measure — never a constant in
 * price units (RESEARCH_RULES R3); `rules.test.ts` holds it by scaling and shifting every price. The values are
 * `sp2l_mini_backtest.py`'s `P` and `pyramid_run.py`'s context, unchanged (SIGNAL-1_RATIONALE §2): a parameter change
 * is an owner's ruling with a new backtest folder (SIG-C §3), never an edit here to make a test pass.
 *
 * A ratio is held as two integers so that every comparison is exact: `a ≥ (3/2)·b` is tested as `2a ≥ 3b`.
 */

export interface Ratio {
  readonly num: number
  readonly den: number
}

export const SP2L_RULES = {
  /** The signal bar's OPENING minute, broker clock, both ends inclusive (`win_from` / `win_to`). */
  windowFromMinute: 10 * 60 + 30,
  windowToMinute: 15 * 60 + 10,
  /** Signal bar range ≥ 1.5 × the mean range of the 10 bars before it (`vol_lookback`, `vol_mult`). */
  volLookback: 10,
  volMult: { num: 3, den: 2 } satisfies Ratio,
  /** Body ≥ 60 % of the signal bar's range, closing in the signal's direction (`body_min`). */
  bodyMin: { num: 3, den: 5 } satisfies Ratio,
  /** The 3-bar gap — key.low − pre.high for a LONG, pre.low − key.high for a SHORT — ≥ 10 % of the SIGNAL bar's range
   *  (`gap_min_pct`; the owner's plan-mode ruling of 2026-10-31: the signal range, as §2 and the script, not ATR). */
  gapMin: { num: 1, den: 10 } satisfies Ratio,
  /** ATR(14, M1), true range (`atr_n`); SL = the pre-signal bar's low (LONG) / high (SHORT) ∓ 1.0 × ATR (`atr_k`). */
  atrBars: 14,
  atrK: { num: 1, den: 1 } satisfies Ratio,
  /** TP = E1 ± 2R (SIGNAL-1_RATIONALE §2; the 60-trade file was run at 1R, and compares no target). */
  rewardR: 2,
} as const

export const CONTEXT_RULES = {
  /** The M5 bars of [01:00, 09:30) broker — `pyramid_run.py`'s `[start − 9.5 h, start − 1 h)` with start 10:30. */
  fromMinute: 60,
  toMinute: 9 * 60 + 30,
  /** Fewer M5 bars than this in the window: no label (`if len(g) < 60: continue`). */
  minBars: 60,
  /** |close − open| / (high − low) ≥ 0.6, and |close − open| ≥ 3 × ATR(14, M5) (true range). */
  ratioMin: { num: 3, den: 5 } satisfies Ratio,
  moveAtrMin: 3,
  atrBars: 14,
} as const

export type Sp2lRules = typeof SP2L_RULES

/** `⌊n / d⌋` for integers, d > 0 — by remainder, so no binary fraction is ever involved. */
export function floorDiv(n: number, d: number): number {
  const remainder = ((n % d) + d) % d
  return (n - remainder) / d
}

/** `⌈n / d⌉` for integers, d > 0. */
export function ceilDiv(n: number, d: number): number {
  return -floorDiv(-n, d)
}

/** `n / d` to the nearest integer, d > 0; a half goes DOWN when `tiesDown`, else up. */
export function nearestDiv(n: number, d: number, tiesDown: boolean): number {
  const quotient = floorDiv(n, d)
  const twice = 2 * (n - quotient * d)
  return twice > d || (twice === d && !tiesDown) ? quotient + 1 : quotient
}
