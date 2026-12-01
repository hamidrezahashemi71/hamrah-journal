import type { TackPlace } from '../../shared/schemas/day-tack.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **The SQL of «سنجاق»** (DAY-PIN-1, migration 0087, D-1117) — every writer of `cards.day_tack` but two clears: the restore's
 * (`restoreCard`) and the day move's (`updateCard`). ★'s shape: not a card edit, so no `updated_at` and no revision. Which
 * place a card takes is the domain's (`server/domain/day-tack.ts`), asked by the sequences of `server/http/day-tack.ts`.
 *
 * **"Held" is the index's own predicate** — `day_tack IS NOT NULL AND deleted_at IS NULL` — never the page's `visible('live')`:
 * a #live whose trade is in the bin is on no page and still holds its place in `idx_cards_day_tack`. A read that missed it would
 * renumber into a raw UNIQUE error (data-integrity-reviewer MAJOR-2).
 */

/** What a page can show, here a COLUMN of the read below and never its filter — a constant, so `cards-visibility.test.ts` does not count it as one. */
const SHOWN = visible('live')

/** The day's places as the index holds them, each saying whether a page can show its card. Unfiltered on purpose (`cards-visibility.test.ts`). */
export function heldTacks(db: Db, accountId: string, day: string): { id: string; place: TackPlace; shown: boolean }[] {
  const rows = db
    .prepare(`SELECT id, day_tack AS place, (${SHOWN}) AS shown FROM cards WHERE account_id = ? AND day = ? AND day_tack IS NOT NULL AND deleted_at IS NULL ORDER BY day_tack`)
    .all(accountId, day) as { id: string; place: TackPlace; shown: 0 | 1 }[]
  return rows.map(({ id, place, shown }) => ({ id, place, shown: shown === 1 }))
}

/** Give a card its place, or take it (null). A card in the bin, or none: false — the bin's row is kept as it was. */
export function setTackPlace(db: Db, cardId: string, place: TackPlace | null): boolean {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // his tack never lands on a mechanical card (SIM-4)
  return db.prepare('UPDATE cards SET day_tack = ? WHERE id = ? AND deleted_at IS NULL').run(place, cardId).changes === 1
}
