import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { holdsOneR } from '../../shared/schemas/plan-marks.ts'
import { BUILD_INPUTS, PLAN_BUILD_COLUMNS } from '../../shared/schemas/plan-rules.ts'
import type { Db } from '../db/connection.ts'
import { CardNotEditable } from './card-refusals.ts'
import { visible } from './card-visibility.ts'

export { PLAN_BUILD_COLUMNS }

/**
 * **What a patch does to a built plan's derivation, and to a trade's grade** (PLAN-3, `data-integrity-reviewer`). Lifted
 * out of `cards.ts`, which sits at the ~250 rule.
 *
 * - **A built plan moved to another side or symbol** keeps no derivation: what «ساخت #plan» derived and the rules it
 *   wrote described the old one — a SHORT's invalidation saved on a LONG would be evaluated by SIG-A the wrong way
 *   round. Cleared in the same write, as a missed plan's verdict is when what it was read from changes (GREEN-3).
 * - **A trade's grade is the link's alone** (D-837): copied from its plan once (`inheritPlanGrade`); a patch may not
 *   regrade an outcome. The create refuses one too (`CreateCardInputSchema`).
 */
const NO_BUILD: Readonly<Record<(typeof PLAN_BUILD_COLUMNS)[number], null>> = Object.freeze(
  Object.fromEntries(PLAN_BUILD_COLUMNS.map((column) => [column, null])) as Record<(typeof PLAN_BUILD_COLUMNS)[number], null>,
)

/** The merged row to validate, and whether its derivation is cleared with it. */
export function unbuiltIfMoved<Row extends Pick<Card, (typeof BUILD_INPUTS)[number]>>(current: Card, merged: Row): { row: Row; rebuilt: boolean } {
  const rebuilt = current.plan_sources !== null && BUILD_INPUTS.some((column) => merged[column] !== current[column])
  return { row: rebuilt ? { ...merged, ...NO_BUILD } : merged, rebuilt }
}

/** The clearing, as its own statement: the UPDATE never writes these columns (`NEVER_UPDATED`). Call inside the write. */
export function clearBuild(db: Db, id: string): void {
  db.prepare(`UPDATE cards SET ${PLAN_BUILD_COLUMNS.map((column) => `${column} = NULL`).join(', ')} WHERE id = ? AND ${visible('live')}`).run(id)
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
