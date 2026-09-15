import { riskBudgetMinor, sizeForRisk, type InstrumentSpec } from './risk.ts'

/**
 * **Whether a position breaks the account's own rules** — the warnings (`PROMPT_DAY11E.md` Part B, D-140).
 *
 * Pure, and never stored. A warning is a function of the row and the account's two thresholds, so
 * storing it would be D-003's defect one level down: a copy that goes stale the day a threshold changes.
 * The brief's B4 supersedes `PHASE2_PLAN_CARD_SPEC.md` Part 1 §6's `warnings_fired` column for exactly
 * that reason.
 *
 * ## It judges the figure on screen, not a more precise one behind it
 *
 * Both comparisons take the **rounded** figures the read-out prints — `riskActualPctBp` and
 * `rrHundredths` — rather than recomputing exact ratios. A true 1.996 R prints `2.00`; judged exactly it
 * would warn "under 2.00" beside a figure reading `2.00`, which is the screen contradicting itself. The
 * rule he wrote is about the number he reads. Equal to the limit is within it.
 *
 * ## Each warning carries the number that fixes it
 *
 * His own data (Part 1 §1): the R:R rule broke on 20 of 25 trades. A warning that fires that often has
 * to be worth reading the twentieth time, so each one carries what he can act on — the target that makes
 * the floor, the size that keeps the ceiling — computed by the same functions that size the position.
 */

export interface Thresholds {
  /** Basis points of the balance, `100` = 1.00%. `null`: no ceiling, no warning. */
  readonly riskPctMaxBp: number | null
  /** Hundredths of R, `200` = 2.00. `null`: no floor, no warning. */
  readonly rrMinHundredths: number | null
}

/**
 * An account's thresholds, or none while the account has not loaded — silence rather than a guessed rule.
 * Display only: nothing that saves reads this, so an unloaded account cannot record anything wrong.
 */
export function thresholdsOf(
  account: { readonly risk_pct_max_bp: number | null; readonly rr_min_hundredths: number | null } | null,
): Thresholds {
  return account === null
    ? { riskPctMaxBp: null, rrMinHundredths: null }
    : { riskPctMaxBp: account.risk_pct_max_bp, rrMinHundredths: account.rr_min_hundredths }
}

/** The figures a position already shows, plus what is needed to work out the fix. */
export interface PositionFigures {
  readonly instrument: InstrumentSpec | null
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  /** The realised risk as a percentage, exactly as printed. `null` when it cannot be computed. */
  readonly riskActualPctBp: number | null
  /** The R:R, exactly as printed. */
  readonly rrHundredths: number | null
  /**
   * The balance the percentage was measured against — a saved card's `balance_at_plan_minor`, a new
   * card's current balance. `null` when unknown, and then there is no size to suggest (D-102).
   */
  readonly balanceMinor: number | null
}

export interface RiskOverMax {
  readonly limitBp: number
  readonly actualBp: number
  /** The largest size that keeps the risk within the ceiling, or `null` when not even the smallest lot does. */
  readonly lotsAtLimitHundredths: number | null
}

export interface RrBelowMin {
  readonly limitHundredths: number
  readonly actualHundredths: number
  /** The nearest target whose printed R:R is at least the floor, at the instrument's scale. */
  readonly targetAtLimitScaled: number | null
}

export interface PositionChecks {
  readonly riskOverMax: RiskOverMax | null
  readonly rrBelowMin: RrBelowMin | null
}

export function positionChecks(figures: PositionFigures, thresholds: Thresholds): PositionChecks {
  return { riskOverMax: riskOverMax(figures, thresholds), rrBelowMin: rrBelowMin(figures, thresholds) }
}

function riskOverMax(figures: PositionFigures, { riskPctMaxBp }: Thresholds): RiskOverMax | null {
  const actualBp = figures.riskActualPctBp
  if (riskPctMaxBp === null || actualBp === null || actualBp <= riskPctMaxBp) return null

  const { instrument, entryScaled, stopScaled, balanceMinor } = figures
  if (instrument === null || entryScaled === null || stopScaled === null || balanceMinor === null) {
    return { limitBp: riskPctMaxBp, actualBp, lotsAtLimitHundredths: null }
  }

  // Sized the way a plan is sized, so the suggestion is the size the form itself would propose at the
  // ceiling — floored to the lot step, never over it (§5 rule 1).
  const sized = sizeForRisk({
    instrument,
    entryScaled,
    stopScaled,
    riskBudgetMinor: riskBudgetMinor(riskPctMaxBp, balanceMinor),
  })
  return { limitBp: riskPctMaxBp, actualBp, lotsAtLimitHundredths: sized.ok ? sized.volume_lots_hundredths : null }
}

function rrBelowMin(figures: PositionFigures, { rrMinHundredths }: Thresholds): RrBelowMin | null {
  const actualHundredths = figures.rrHundredths
  if (rrMinHundredths === null || actualHundredths === null || actualHundredths >= rrMinHundredths) return null

  const { entryScaled, stopScaled } = figures
  return {
    limitHundredths: rrMinHundredths,
    actualHundredths,
    targetAtLimitScaled:
      entryScaled === null || stopScaled === null ? null : targetReaching(entryScaled, stopScaled, rrMinHundredths),
  }
}

/**
 * The nearest target that **reaches** the floor — the reward rounded **up** to a whole tick.
 *
 * Not `targetForR`, which rounds to nearest because it seeds a target rather than promising one. When the
 * exact reward falls between ticks, nearest can land a tick short: a 0.29 stop at a 1.25 floor gives 0.36,
 * which prints 1.24 beside a note saying it reaches 1.25 (`data-integrity-reviewer`, 11e).
 */
function targetReaching(entry: number, stop: number, floor: number): number | null {
  const distance = Math.abs(entry - stop)
  if (distance === 0) return null
  const reward = Math.floor((distance * floor + 99) / 100)
  return stop < entry ? entry + reward : entry - reward
}
