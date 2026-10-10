import type { DayFigures, Drawdown } from './day-figures.ts'
import type { Alert, Fired, GuardFacts, RuleId } from './facts.ts'

/** Everything a rule may read: the facts, what was derived from them once, and what already fired today. */
export interface GuardContext {
  readonly facts: GuardFacts
  /** Null when today's deals were not read. */
  readonly figures: DayFigures | null
  /** Null when the history or today's deals were not read. */
  readonly drawdown: Drawdown | null
  readonly fired: readonly Fired[]
}

/**
 * **One rule of the live guard.** `judge` returns the alerts to fire now, already less the ones that fired, or
 * `'unavailable'` when a fact it needs was not read — said on screen, never silently skipped. A rule he switched off
 * returns no alerts: off is an answer, not a gap.
 */
export interface GuardRule {
  readonly id: RuleId
  judge(context: GuardContext): readonly Alert[] | 'unavailable'
}
