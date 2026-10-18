import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { VolumeLotsSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'

/**
 * **The one write that puts a closed volume on a `#result` already in the journal** (UX-5, D-498) — a result written
 * before 0028, or by an older connector, whose closing deal a sync has just read again. A result the sync *creates*
 * takes its volume with the card (`result-fill.ts`); this is only for the ones already there.
 *
 * **Empty → value, once** (`card-excursion.ts`'s pattern; D-323's "guards twice"). The UPDATE names the account and
 * the deal's ticket and says `IS NULL`, so a result that holds its volume is never written again, and a deal is only
 * ever written onto the card that holds its ticket. A deleted result is not written (`visible('live')`): a sync reads
 * through the filtered lists and writes nothing he cannot see.
 *
 * `updated_at` moves, as it does for every other blank fill — the row did change.
 */
const HOLDS_A_CLOSED_VOLUME = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, 'closed_volume_lots_hundredths')).map((kind) => `'${kind.id}'`).join(', ')

export interface ClosedVolumeFill {
  /** The closing deal the card must hold. */
  readonly ticket: string
  readonly closed_volume_lots_hundredths: number
}

/** One transaction for the whole list. Returns how many cards were written — a result already filled counts as none. */
export function fillClosedVolumes(db: Db, accountId: string, fills: readonly ClosedVolumeFill[], updatedAt: string, written: WrittenBy): number {
  // The cards to write, chosen once here; the UPDATE writes exactly these by id, each with its revision beside it
  // (`data-integrity-reviewer`, FIELD-1E: two copies of one condition could drop or invent a revision).
  const targets = db.prepare(
    `SELECT id FROM cards
      WHERE account_id = @accountId AND mt5_ticket = @ticket AND kind IN (${HOLDS_A_CLOSED_VOLUME})
        AND closed_volume_lots_hundredths IS NULL AND ${visible('live')}`,
  )
  const write = db.prepare(
    `UPDATE cards SET closed_volume_lots_hundredths = @volume, updated_at = @updatedAt
      WHERE id = @id AND closed_volume_lots_hundredths IS NULL AND ${visible('live')}`,
  )
  return db.transaction((): number => {
    let count = 0
    for (const one of fills) {
      // Through the schema first: a volume the table would refuse is a refusal here, by name, before anything is written.
      const volume = VolumeLotsSchema.parse(one.closed_volume_lots_hundredths)
      const before = (targets.all({ accountId, ticket: one.ticket }) as { id: string }[]).flatMap(({ id }) => getCard(db, id) ?? [])
      for (const card of before) {
        if (write.run({ id: card.id, updatedAt, volume }).changes !== 1) continue
        count += 1
        const after = getCard(db, card.id)
        if (after !== null) appendRevision(db, { card: after, written, at: updatedAt, before: card })
      }
    }
    return count
  })()
}
