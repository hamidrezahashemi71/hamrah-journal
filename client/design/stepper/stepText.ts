import { decimalProblem, formatScaled, parseDecimalToScaled } from '../../../shared/price.ts'

/**
 * **One step of a number box, as text** (UX-3 item 2). Pure.
 *
 * Every number box in this app is a text input, because `type="number"` hands back a float (CLAUDE.md rule 1). So the
 * browser's own spinner is not available, and this is what replaces it: the text is read into a whole number of scaled
 * units by the parser the save uses, moved by a whole step, and written back by `formatScaled`. No float is involved,
 * so forty quarter-steps from `0.10` are exactly `10.10`.
 *
 * Everything in a `StepSpec` is in scaled units: at `scale: 100`, `step: 25` is a quarter and `max: 10_000` is 100.00.
 */
export interface StepSpec {
  /** 1 for a whole number, 100 for two decimals. */
  readonly scale: 1 | 100
  readonly step: number
  readonly min: number
  /** `null` when the box has no most. */
  readonly max: number | null
  /** What a press makes of an empty box — the box's usual value. */
  readonly start: number
}

/** A quarter of a percent, and of an R:R — the owner's ruling (2026-10-11), over 0.5 and 0.1. */
export const PERCENT_STEP = 25

/**
 * How the step was asked for. A `press` of a button is a decision; a `wheel` over a focused box may not be — so only a
 * press fills an empty box. Empty means "this rule is off", and a wheel must never switch a rule on.
 */
export type StepSource = 'press' | 'wheel'

export function stepText(text: string, direction: 1 | -1, spec: StepSpec, source: StepSource): string {
  const trimmed = text.trim()
  if (trimmed === '') return source === 'press' ? formatScaled(spec.start, spec.scale) : text
  // What cannot be read is left exactly as typed: the save refuses it beside the box, in its own words.
  if (decimalProblem(trimmed, spec.scale) !== null) return text

  const next = parseDecimalToScaled(trimmed, spec.scale, 'number') + direction * spec.step
  const capped = spec.max === null ? next : Math.min(next, spec.max)
  return formatScaled(Math.max(capped, spec.min), spec.scale)
}
