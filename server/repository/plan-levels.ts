import type { LevelsSetAt } from '../../shared/plan-conditions/watch.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { InvalidationKindSchema, type InvalidationKind } from '../../shared/schemas/plan-rules.ts'
import { ScaledPriceSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { listRevisions } from './card-revisions.ts'
import { lastReopenOf } from './plan-lapse.ts'

/**
 * **When a plan's levels and its own expiry were last set, by its own history** (PLAN-CANCEL-1A, D-1044) — the newest line
 * that changed what each rule is judged by. Not a column: the history is the record of an edit (as `lastReopenOf` reads
 * a reopen). data-integrity-reviewer's M1: every input of a rule restarts it, or an edit is judged on bars from before it.
 *
 * - **The invalidation** is judged on the plan's side, at the symbol's scale: its kind, its level, the side, the symbol.
 * - **The structural cancel**: its level and the symbol; **and never before his last «باز کردن دوباره»** (reviewer's
 *   minor 5): a touch while the plan was closed by another rule is not a touch of the plan he reopened. Not the entry or
 *   the side (the reviewer's minor 1 on the diff): the touch's side is read against the entry, and an entry moved across
 *   the level is refused unless the level moves with it (`refusePlanLevels`), which restarts it anyway — an entry nudged
 *   on the same side must never lose a touch the engine already kept.
 * - **«ساعت انقضا»**: the line that set it — a plan is never closed «منقضی شد» before he wrote the time (minor 7).
 *
 * Absent when no line names them: the plan's save is then the moment (`planToWatch`, the lapse pass).
 */
const INVALIDATION_INPUTS: ReadonlySet<string> = new Set(['invalidation_kind', 'invalidation_level_scaled', 'direction', 'symbol'])
const STRUCTURAL_INPUTS: ReadonlySet<string> = new Set(['structural_cancel_price_scaled', 'symbol'])
const EXPIRY_INPUTS: ReadonlySet<string> = new Set(['plan_expiry_broker_minute'])

export interface PlanLevelsSetAt extends LevelsSetAt {
  readonly expiry: string | null
}

export function levelsSetAtOf(db: Db, cardId: string): PlanLevelsSetAt {
  const revisions = listRevisions(db, cardId) // newest first
  const newest = (inputs: ReadonlySet<string>): string | null =>
    revisions.find((revision) => revision.changes.some((change) => inputs.has(change.field)))?.at ?? null
  const structural = newest(STRUCTURAL_INPUTS)
  const reopened = lastReopenOf(db, cardId)
  const later = reopened !== null && (structural === null || Date.parse(structural) < reopened) ? new Date(reopened).toISOString() : structural
  return { invalidation: newest(INVALIDATION_INPUTS), structural: later, expiry: newest(EXPIRY_INPUTS) }
}

/**
 * **A plan's invalidation as he first saved it** (PLAN-CANCEL-1A, for the blind quality call, D-860's rule "a plan as
 * first saved") — the invalidation is his to edit now, so its row is no longer its first value. The earliest line after
 * the creation that changed a column says, in its `from`, what the column held before; with no such line the row is
 * still as saved. A value no schema reads as an invalidation is absent, never guessed.
 */
export function invalidationAsSaved(db: Db, card: Pick<Card, 'id' | 'invalidation_kind' | 'invalidation_level_scaled'>): { rule: InvalidationKind; level_scaled: number } | null {
  const edits = listRevisions(db, card.id).filter((revision) => revision.seq > 0).reverse() // oldest first, its creation (seq 0) left out
  const first = (field: 'invalidation_kind' | 'invalidation_level_scaled'): unknown => {
    const change = edits.flatMap((revision) => revision.changes).find((one) => one.field === field)
    return change === undefined ? card[field] : change.from
  }
  const rule = InvalidationKindSchema.safeParse(first('invalidation_kind'))
  const level = ScaledPriceSchema.safeParse(first('invalidation_level_scaled'))
  return rule.success && level.success ? { rule: rule.data, level_scaled: level.data } : null
}
