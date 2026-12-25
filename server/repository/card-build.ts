import { getCardKind } from '../../shared/card-kinds/index.ts'
import { cancelWhenOf } from '../../shared/plan-cancel.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { invalidationOffSide } from '../../shared/schemas/plan-cancel.ts'
import { holdsOneR } from '../../shared/schemas/plan-marks.ts'
import { BUILD_INPUTS, PLAN_WRITE_ONCE_COLUMNS } from '../../shared/schemas/plan-rules.ts'
import type { Db } from '../db/connection.ts'
import { CardNotEditable } from './card-refusals.ts'
import { visible } from './card-visibility.ts'

/**
 * **What a patch does to a built plan's derivation, and to a trade's grade** (PLAN-3, `data-integrity-reviewer`). Lifted
 * out of `cards.ts`, which sits at the ~250 rule.
 *
 * - **A built plan moved to another side or symbol** keeps no derivation: what «ساخت #plan» derived described the old one.
 *   Cleared in the same write, as a missed plan's verdict is when what it was read from changes (GREEN-3). **Its
 *   invalidation is his since PLAN-CANCEL-1A** (D-1043) and stays: the levels' own rules below refuse a move that would
 *   leave it wrong, with a sentence, rather than clearing what he wrote.
 * - **A trade's grade is the link's alone** (D-837): copied from its plan once (`inheritPlanGrade`); a patch may not
 *   regrade an outcome. The create refuses one too (`CreateCardInputSchema`).
 */
const NO_BUILD: Readonly<Record<(typeof PLAN_WRITE_ONCE_COLUMNS)[number], null>> = Object.freeze(
  Object.fromEntries(PLAN_WRITE_ONCE_COLUMNS.map((column) => [column, null])) as Record<(typeof PLAN_WRITE_ONCE_COLUMNS)[number], null>,
)

type Levels = Pick<Card, 'direction' | 'symbol' | 'entry_price_scaled' | 'structural_cancel_price_scaled' | 'invalidation_kind' | 'invalidation_level_scaled' | 'target2_price_scaled'>

/**
 * The merged row to validate, and whether its derivation is cleared with it — **after the plan's levels are judged as a
 * write** (`refusePlanLevels`): the one place every patch of a card passes with both rows in hand.
 */
export function unbuiltIfMoved<Row extends Pick<Card, (typeof BUILD_INPUTS)[number]> & Levels>(current: Card, merged: Row, patch: Readonly<Record<string, unknown>>): { row: Row; rebuilt: boolean } {
  refusePlanLevels(current, merged, patch)
  const rebuilt = current.plan_sources !== null && BUILD_INPUTS.some((column) => merged[column] !== current[column])
  return { row: rebuilt ? { ...merged, ...NO_BUILD } : merged, rebuilt }
}

/**
 * **A plan's two levels, judged as a write** (PLAN-CANCEL-1A; data-integrity-reviewer's M1) — never as a read: an old row
 * must still read (`invalidationOffSide`). Each refusal names what to do in the form's «لغو ساختاری» box:
 *
 * - **an invalidation on the winning side of the entry**, when the write moves the invalidation, the entry or the side —
 *   SIG-A would judge it beyond at once;
 * - **the entry moved across a structural cancel it left as it was** — the level's side is read against the entry, so
 *   "at or below" would turn "at or above" with no word from him;
 * - **another symbol under a level the patch does not name** — a level is a price at the old symbol's scale. The form
 *   always sends the box's five columns, re-read at the new symbol's scale where he sees them; this guards every other
 *   caller of the patch (the reviewer's note 6). A second target (0096) is such a price, and held the same.
 */
export function refusePlanLevels(current: Levels | null, merged: Levels, patch: Readonly<Record<string, unknown>>): void {
  const moved = (column: keyof Levels): boolean => current === null || merged[column] !== current[column]
  const side = invalidationOffSide(merged)
  if (side !== null && (moved('invalidation_level_scaled') || moved('invalidation_kind') || moved('entry_price_scaled') || moved('direction'))) {
    throw new CardNotEditable(side === 'LONG' ? "a LONG's invalidation is at or below its entry — move it in «لغو ساختاری», or clear it" : "a SHORT's invalidation is at or above its entry — move it in «لغو ساختاری», or clear it")
  }
  if (current === null) return
  const level = current.structural_cancel_price_scaled
  const was = current.entry_price_scaled
  const now = merged.entry_price_scaled
  if (level !== null && merged.structural_cancel_price_scaled === level && was !== null && now !== null && now !== level && cancelWhenOf(level, now) !== cancelWhenOf(level, was)) {
    throw new CardNotEditable('the entry moved across its structural cancel — move the level, or clear it, in the same save')
  }
  if (merged.symbol !== current.symbol) {
    const kept = (column: 'structural_cancel_price_scaled' | 'invalidation_level_scaled' | 'target2_price_scaled'): boolean => merged[column] !== null && !(column in patch)
    if (kept('structural_cancel_price_scaled') || kept('invalidation_level_scaled') || kept('target2_price_scaled')) throw new CardNotEditable('another symbol: its levels are prices of the old one — write them again, or clear them, in the same save')
  }
}

/** The clearing, as its own statement: the UPDATE never writes these columns (`NEVER_UPDATED`). Call inside the write. */
export function clearBuild(db: Db, id: string): void {
  db.prepare(`UPDATE cards SET ${PLAN_WRITE_ONCE_COLUMNS.map((column) => `${column} = NULL`).join(', ')} WHERE id = ? AND ${visible('live')}`).run(id)
}

/**
 * **An automatic 1R target that a patch moved off its 1R price is his figure now** (UX-8 A3, D-978): any write that
 * changes the entry, the stop, the side or the target so that the target is no longer `2·entry − stop` — the form, the
 * send dialog's «اصلاح», anything later — clears `AUTO_1R` in the same write, so the mark never says a typed figure was
 * the journal's (`auto_1r_target_is_one_r` is the table's last line). A patch that names `target_rule` itself is judged
 * as sent: `AUTO_1R` on a figure that is not 1R is refused by `CardSchema`.
 */
export function oneRKept<Row extends Pick<Card, 'target_rule' | 'direction' | 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled'>>(merged: Row, patch: Readonly<Record<string, unknown>>): Row {
  if (merged.target_rule === null || 'target_rule' in patch || holdsOneR(merged)) return merged
  return { ...merged, target_rule: null }
}

/** A patch that would change a linked kind's grade — a trade's — is refused, naming the column. */
export function refuseLinkedGradeEdit(card: Card | null, patch: Readonly<Record<string, unknown>>): Card | null {
  if (card === null || getCardKind(card.kind).linkedFrom === null || !('grade' in patch) || patch.grade === card.grade) return card
  throw new CardNotEditable(`a ${getCardKind(card.kind).hashtag} card takes its grade from its plan, once — it is not edited`)
}
