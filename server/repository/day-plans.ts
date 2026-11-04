import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { CardRevision, RevisionValue } from '../../shared/schemas/card-revision.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'
import { listCreationsByCards, listRevisions } from './card-revisions.ts'

/**
 * **A broker day's #plans, and each as he first saved it** — what SIG-A's blind quality call is asked about (D-860). "Plan" is
 * the kinds a card can be recorded from (`linkedFrom`), read off the registry rather than named, as `open-plans.ts` does.
 */
const PLAN_KIND_IDS: CardKindId[] = [...new Set(CARD_KIND_LIST.flatMap((kind) => (kind.linkedFrom === null ? [] : [kind.linkedFrom])))]

/**
 * The live plans **saved** in `[fromUnix, toUnix)` (UTC seconds), in the order a day reads — by the instant of the save,
 * never by `card.day`, his local day, which around midnight is not the broker's (`data-integrity-reviewer`, D-866).
 */
export function listPlansSavedBetween(db: Db, accountId: string, fromUnix: number, toUnix: number): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND unixepoch(created_at) >= ? AND unixepoch(created_at) < ? AND kind IN (${PLAN_KIND_IDS.map(() => '?').join(', ')}) AND ${visible('live')} ${ORDER}`)
    .all(accountId, fromUnix, toUnix, ...PLAN_KIND_IDS)
  return rows.map((row) => cardOfRow(row))
}

/**
 * **A card's first values: its revision 0** (FIELD-1E, D-602) — every column it was created with, by name; a column
 * absent was empty. Null when the card has no revision 0 to read, **or only one a restore supplied** from the card as it
 * stood then (`restore-revisions.ts`, actor `restore`): then nothing may be said of it as first saved (D-866).
 */
export function firstValuesOf(db: Db, cardId: string): FirstValues | null {
  const creation = listRevisions(db, cardId).find((revision) => revision.seq === 0)
  return creation === undefined ? null : valuesOf(creation)
}

export interface FirstValues {
  readonly at: string
  readonly values: ReadonlyMap<string, RevisionValue>
}

/**
 * **Many cards' first values, in one query** (SMB7-A, D-927) — `firstValuesOf`'s answer card by card, with its rule: a
 * card with no revision 0, or only a restore's, is absent from the map, so nothing is said of it as first saved.
 */
export function firstValuesOfCards(db: Db, cardIds: readonly string[]): ReadonlyMap<string, FirstValues> {
  return new Map(listCreationsByCards(db, cardIds).flatMap((creation) => {
    const first = valuesOf(creation)
    return first === null ? [] : [[creation.card_id, first] as const]
  }))
}

function valuesOf(creation: CardRevision): FirstValues | null {
  if (creation.actor === 'restore') return null
  return { at: creation.at, values: new Map(creation.changes.map((change) => [change.field, change.to])) }
}
