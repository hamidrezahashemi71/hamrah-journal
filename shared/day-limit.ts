import { riskPctBpOf } from './risk.ts'

/**
 * **Whether a day's realised loss has reached the account's daily limit** — audit §3.1 (14, D-205).
 *
 *   loss % = − (net of the day's #result cards) ÷ the balance at the **start** of that day
 *
 * The start, not the live balance: a denominator that falls as the day's losses land makes the percentage climb for
 * the wrong reason. Both figures come from the server (`server/domain/day-loss.ts`); this only judges them.
 *
 * Pure and never stored, like `position-checks.ts` — and judged the same way, **on the figure as printed**: a loss
 * that prints `3.00%` beside a `3.00%` limit has reached it. Equal is reached; a limit is a line not to cross, and
 * he asked to be told when he is on it.
 *
 * It never blocks anything. The journal records what he did, including what he should not have done.
 */
export interface DayLimitCheck {
  /** The day's net loss as a percentage of its start, in basis points. */
  readonly lossBp: number
  readonly limitBp: number
  readonly reached: boolean
}

/**
 * `null` when there is nothing to say: no limit set, a day that is flat or up, or a start at or below zero — where a
 * percentage has nothing to be a percentage of (D-102).
 */
export function dayLimitCheck(
  netMinor: number,
  startBalanceMinor: number,
  limitBp: number | null,
): DayLimitCheck | null {
  if (limitBp === null || netMinor >= 0 || startBalanceMinor <= 0) return null
  const lossBp = riskPctBpOf(-netMinor, startBalanceMinor)
  return { lossBp, limitBp, reached: lossBp >= limitBp }
}
