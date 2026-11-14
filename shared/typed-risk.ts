import { CARD_KINDS } from './card-kinds/index.ts'
import type { CardKindId } from './card-kinds/types.ts'

/**
 * **A risk typed afterwards — when it may be typed, and when taken back** (PLAYS-1C, D-1002; his PLAY-1A Q1, PLAYS-1B
 * Q3 and the plan-mode rulings of 2026-11-14). Pure (rule 8): the repository reads the facts and asks; the route turns a
 * sentence into a 400.
 *
 * Typed once, into a blank, only where it is needed: a closed #trade with no recorded R. **Final after its undo**: the
 * strip shows 15 seconds; the writer takes the undo for 5 seconds more (a press on the strip's last second still has to
 * travel, and the moment is stored to the second) — then refuses it. By his Q1 the window is this, the app's: the schema
 * refuses any change of the amount or its moment, and lets a clear through.
 */

/** The strip's window — the deletion strip's (`DELETE_WINDOW_MS`), the trigger's (`TRIGGER_UNDO_MS`). */
export const TYPED_RISK_UNDO_MS = 15_000
/** What the writer still takes after it. */
export const TYPED_RISK_GRACE_MS = 5_000

/** A kind takes a typed risk when its schema declares the column — from the registry, never a kind named here (rule 7). */
export const takesTypedRisk = (kind: CardKindId): boolean => Object.hasOwn(CARD_KINDS[kind].schema.shape, 'risk_typed_minor')

export interface TypedRiskFacts {
  readonly kind: CardKindId
  readonly deleted_at: string | null
  readonly risk_typed_minor: number | null
  readonly risk_typed_at: string | null
  /** `tradeOutcome`'s state: a trade with no settling card is open. */
  readonly closed: boolean
  /** The R its stop when set gives (`tradeOutcome`); null with no risk to divide by — or while open. */
  readonly recorded_r_hundredths: number | null
}

export function typeRiskRefusal(facts: TypedRiskFacts, riskMinor: number): string | null {
  if (!takesTypedRisk(facts.kind)) return 'only a trade takes a typed risk'
  if (facts.deleted_at !== null) return 'this trade is in the bin'
  if (!Number.isSafeInteger(riskMinor) || riskMinor <= 0) return 'a risk is an amount above 0'
  if (!facts.closed) return 'this trade is still open — a risk is typed once it has closed'
  if (facts.recorded_r_hundredths !== null) return 'this trade has an R from its stop — a typed risk is never needed beside it'
  if (facts.risk_typed_minor !== null) return 'this trade’s risk was typed already — it is final'
  return null
}

/** His undo: only of a risk typed, and only within the window — after it the risk is final. */
export function untypeRiskRefusal(facts: Pick<TypedRiskFacts, 'kind' | 'deleted_at' | 'risk_typed_minor' | 'risk_typed_at'>, nowMs: number): string | null {
  if (!takesTypedRisk(facts.kind)) return 'only a trade takes a typed risk'
  if (facts.deleted_at !== null) return 'this trade is in the bin'
  if (facts.risk_typed_minor === null || facts.risk_typed_at === null) return 'no risk was typed on this trade'
  const elapsed = nowMs - Date.parse(facts.risk_typed_at)
  if (elapsed >= TYPED_RISK_UNDO_MS + TYPED_RISK_GRACE_MS) return 'the 15 seconds to take it back have passed — it is final'
  // Stored after now: the clock was set back, or a restored file wrote it — it never reopens the window.
  if (elapsed < 0) return 'it was typed after this moment by the clock — it is final'
  return null
}
