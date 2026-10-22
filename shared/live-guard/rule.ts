import type { DayBudget } from './budget.ts'
import type { DayFigures, Drawdown } from './day-figures.ts'
import type { Alert, Fired, GuardFacts, RuleId } from './facts.ts'
import type { PropFigures } from './prop.ts'
import type { PropDrawdown } from './prop-drawdown.ts'
import type { PyramidView } from './pyramid-view.ts'

/** Everything a rule may read: the facts, what was derived from them once, and what already fired today. */
export interface GuardContext {
  readonly facts: GuardFacts
  /** Null when today's deals were not read. */
  readonly figures: DayFigures | null
  /** Null when the history or today's deals were not read. */
  readonly drawdown: Drawdown | null
  /** The daily risk budget's figures (`budget.ts`). Null when the history or today's deals were not read. */
  readonly budget: DayBudget | null
  /** The day's pyramids (`pyramid-view.ts`). Null when today's deals were not read. */
  readonly pyramids: PyramidView | null
  /** The prop firm's two limits and what they judge (`prop.ts`). Null when the history or today's deals were not read. */
  readonly prop: PropFigures | null
  /** The prop firm's daily and total drawdown (`prop-drawdown.ts`). Null when today's deals were not read. */
  readonly propDrawdown: PropDrawdown | null
  readonly fired: readonly Fired[]
}

/**
 * **One rule of the live guard.** `judge` returns the alerts to fire now, already less the ones that fired, or
 * `'unavailable'` when a fact it needs was not read — said on screen, never silently skipped. A rule he switched off
 * returns no alerts: off is an answer, not a gap. `'no-recorder'` is a rule that needs the recorder on an account
 * where none runs: not available there, and said so (Addendum B §12).
 */
export interface GuardRule {
  readonly id: RuleId
  judge(context: GuardContext): readonly Alert[] | 'unavailable' | 'no-recorder'
}
