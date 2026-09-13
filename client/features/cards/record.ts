import { getCardKind, kindRecordedFrom } from '../../../shared/card-kinds/index.ts'
import type { CardKindDefinition, CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardSeed } from './kinds/types.ts'

/**
 * **"Record the trade"** — `PHASE2_PLAN_CARD_SPEC.md` Part 2 §9. Pure, and free of any kind name.
 *
 * The button **creates** a linked card; it never converts one. The plan is not modified, not
 * consumed, not deleted — if the plan became the trade, the intended numbers would be gone and
 * *did I do what I said I would?* would be unanswerable forever.
 */

/** What the card dialog is asked to open when the button is pressed. */
export interface RecordTarget {
  readonly mode: 'record'
  /** The kind being written — read off the registry, never spelled here. */
  readonly kind: CardKindId
  /** The card it is recorded from. Its id becomes the new card's link; its numbers the seed. */
  readonly from: Card
}

/** The dialog target for recording from `source`, or null when nothing is recorded from its kind. */
export function recordTargetFor(source: Card): RecordTarget | null {
  const recorded = kindRecordedFrom(source.kind)
  return recorded === null ? null : { mode: 'record', kind: recorded.id, from: source }
}

/**
 * Columns that are **never** carried from the source into the new card, even though both declare
 * them:
 *
 * - `body` — a plan's notes are its reasoning; a trade's are what happened at the fill.
 * - `from_plan_card_id` — the link is the dialog's to write, on create (D-104).
 * - `balance_at_plan_minor` — the server's, frozen when the *new* card is saved (D-087).
 * - `risk_pct_bp`, `risk_input_mode` — on a trade the percentage is **what its size came to**
 *   (D-083, D-113), measured against the trade's own balance. Copying the plan's would store the
 *   intention in the column that is supposed to record the execution — the exact column the later
 *   plan-versus-trade comparison reads. The form recomputes it from the seeded volume instead.
 */
const NOT_CARRIED = new Set([
  'body',
  'from_plan_card_id',
  'balance_at_plan_minor',
  'risk_pct_bp',
  'risk_input_mode',
])

/**
 * **The plan's numbers, as a starting point he corrects to what actually filled.**
 *
 * Every column both kinds declare, less `NOT_CARRIED` — read off the two schemas, so a column added to
 * the shared position declaration is carried with no edit here, and a kind that shares none carries
 * nothing. A column the source left empty is carried **as empty**: the seed never invents a value the
 * plan did not have.
 */
export function seedFrom(source: Card, target: CardKindDefinition): CardSeed {
  const sourceShape = getCardKind(source.kind).schema.shape
  const carried = Object.keys(target.schema.shape).filter(
    (column) => Object.hasOwn(sourceShape, column) && !NOT_CARRIED.has(column),
  )
  // Keys drawn from both schemas' shapes, so each is a column of `Card`.
  return Object.fromEntries(carried.map((column) => [column, source[column as keyof Card]]))
}
