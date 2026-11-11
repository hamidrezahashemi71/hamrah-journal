import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { POSITION_FACT_COLUMNS } from '../../shared/card-kinds/position.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMN_NAMES } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/*
 * The open plans, moved out of `cards.ts` on day 23B-5 when the closures' predicate would have taken that file past its
 * ceiling (D-141's note: extract, do not trim). Since 23B-5 **a closed plan is not open** either — a plan the broker's
 * order state ended, or one he withdrew (`plan_closures`, D-359) — so the 10-06 Buy Stop's plan stops counting as risk
 * once its closure is written. Still derived, never a status: `NOT EXISTS` on the closures' UNIQUE `card_id`.
 * Since 0043 (GREEN-3 B) **a plan marked «از دست رفت» is not open** either: he saw it and did not take it, so nothing
 * of it is working — no risk on the strip, no «ثبت معامله» offered.
 */

/**
 * The kinds a card can be recorded **from** — PLAN, today — read off `linkedFrom` rather than named,
 * for exactly the reason `BALANCE_KIND_IDS` is (D-061).
 */
export const LINK_SOURCE_KIND_IDS: readonly CardKindId[] = [
  ...new Set(CARD_KIND_LIST.flatMap((kind) => (kind.linkedFrom === null ? [] : [kind.linkedFrom]))),
]
const LINK_SOURCE_SLOTS = LINK_SOURCE_KIND_IDS.map(() => '?').join(', ')

/** `source.id, source.account_id, …` — the join below has two copies of every column. */
const SOURCE_COLUMNS = COLUMN_NAMES.map((column) => `source.${column}`).join(', ')

/**
 * `(source.symbol IS NOT NULL OR …)` — *"this card carries a position"*, in SQL, **built from the same
 * `POSITION_FACT_COLUMNS` the form reads** (11d). Written out by hand it would be the second copy of a
 * rule whose first copy is in `shared/`, and the day one of them gained a column the strip and the
 * form would disagree about which plans have a position. The names come from a constant, never input.
 */
const SOURCE_HAS_POSITION = `(${POSITION_FACT_COLUMNS.map((column) => `source.${column} IS NOT NULL`).join(' OR ')})`

/**
 * **The open plans**: every plan in the account **that has a position** and that no trade has been
 * recorded from yet (`PHASE2_PLAN_CARD_SPEC.md` Part 2 §9, narrowed on 11d).
 *
 * The strip answers *"what do I have working right now?"*, and a plan that is still only words —
 * *"waiting for London"* — has nothing working. Listed, it cluttered that answer and offered a "Record
 * the trade" button that could only create an empty `#trade`. The owner's browser pass found it.
 * Still a predicate, not a status: this narrows what the query asks, and adds no state.
 *
 * Derived at query time by a left join, never stored. A `PLACED / FILLED / CANCELLED` column would be
 * a second source of truth kept in step with the link by hand, and the day it drifted the list would
 * be wrong with nothing to show for it — D-003's reasoning, applied to a status instead of a balance.
 * Delete the trade and the plan is open again; delete the plan and it is simply gone, while the trade
 * keeps its link (D-218). **Both** sides filter deleted cards — the trade's inside the ON, or a left join
 * would drop the plan instead of reopening it.
 *
 * "Plan" is the feature's name, from the spec; which kinds count is `linkedFrom`'s answer. Ordered as
 * a day is — by the instant, then position, then id — so the list reads in the order he wrote them.
 * `idx_cards_from_plan` (migration 0004) is what keeps the join off a full scan.
 */
export function listOpenPlans(db: Db, accountId: string): Card[] {
  const rows: unknown[] = db.prepare(OPEN_PLANS_SQL).all(...openPlansParameters(accountId))
  return rows.map((row) => cardOfRow(row))
}

/**
 * The statement `listOpenPlans` runs, and its parameters — exported for the one test that must look at
 * **this** query rather than a copy of it: the `EXPLAIN QUERY PLAN` check that `idx_cards_from_plan` is
 * used. It used to explain a hand-written copy of the join, which said nothing once the real query grew
 * a predicate (`data-integrity-reviewer`, 11d).
 */
export const OPEN_PLANS_SQL = `SELECT ${SOURCE_COLUMNS}
         FROM cards AS source
         LEFT JOIN cards AS recorded ON recorded.from_plan_card_id = source.id AND ${visible('live', 'recorded')}
        WHERE source.account_id = ? AND ${visible('live', 'source')}
          AND source.kind IN (${LINK_SOURCE_SLOTS})
          AND ${SOURCE_HAS_POSITION}
          AND recorded.id IS NULL
          AND NOT EXISTS (SELECT 1 FROM plan_closures AS closure WHERE closure.card_id = source.id)
          AND source.missed_at IS NULL
        ORDER BY unixepoch(source.occurred_at, 'subsec'), source.sort_index, source.id`

export function openPlansParameters(accountId: string): string[] {
  return [accountId, ...LINK_SOURCE_KIND_IDS]
}
