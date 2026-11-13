import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { Measurement } from '../../shared/clock-history.ts'
import type { UntaggedTrade } from '../../shared/schemas/play-tag.ts'
import { brokerWall } from '../../shared/trade-stamps/broker-wall.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **A trade's play, after the fact — read and written** (PLAY-1A item 1.3, D-993). A play is a setup's name (his Q2), so
 * the column is the trade's own `setup_id`; nothing new is stored.
 *
 * - **Today's untagged trades** (`untaggedTradesOf`): the trades «پایان روز» lists once he ends the day, one press each —
 *   live trades of the account on the header's day (the broker's, placed as every stamp is: `brokerWall`; with no broker
 *   clock, the journal day), naming no setup, and leg 1 or no leg: a later leg follows leg 1 (`effectiveSetup`, D-540),
 *   so it is settled by leg 1's press and never listed on its own.
 * - **The press** (`tagPlays`): **empty → value, once** — the pattern of `inheritPlanSetup` (D-536) and the blank fills
 *   (D-497). `setup_id IS NULL` is in the UPDATE, so a play he set — «بدون پلی» included, a decision and not a blank — is
 *   never replaced, whatever the request asked; one transaction for the list, each write with its revision; the answer
 *   says which were tagged and which skipped. Session B's bulk screen uses the same write.
 *
 * Which kinds: those that name a setup and are positions — a pyramid's legs (`setup_id` and `leg_index` in the kind's
 * schema, read from the registry as `card-order-type.ts` reads its own): today, `#trade`.
 */
const TAKES_A_PLAY = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, 'setup_id') && Object.hasOwn(kind.schema.shape, 'leg_index')).map((kind) => `'${kind.id}'`).join(', ')

/** A day before and a day after the header's day: the broker's day and the journal's differ by hours, never by more. */
function around(day: string): readonly [string, string] {
  const shift = (days: number): string => brokerDayOfUnix(brokerMidnight(day) + days * DAY_SECONDS) // calendar arithmetic, no clock read
  return [shift(-1), shift(1)]
}

export function untaggedTradesOf(db: Db, accountId: string, day: string, offsets: readonly Measurement[]): UntaggedTrade[] {
  const [from, to] = around(day)
  const rows = db.prepare(
    `SELECT id FROM cards
      WHERE account_id = @accountId AND kind IN (${TAKES_A_PLAY}) AND day BETWEEN @from AND @to
        AND setup_id IS NULL AND (leg_index IS NULL OR leg_index = 1) AND ${visible('live')}
      ORDER BY occurred_at, id`,
  ).all({ accountId, from, to }) as { id: string }[]
  return rows.flatMap(({ id }) => {
    const card = getCard(db, id)
    if (card === null) return []
    const onDay = (brokerWall(card, offsets).brokerDay ?? card.day) === day
    return onDay ? [{ card_id: card.id, day: card.day, occurred_at: card.occurred_at, symbol: card.symbol, direction: card.direction }] : []
  })
}

/** A play the list does not hold: refused in words before anything is written (the table's foreign key is the backstop). */
export class PlayRefused extends WriteRefused {
  override name = 'PlayRefused'
}

export interface Tagged {
  readonly tagged: readonly string[]
  readonly skipped: readonly string[]
}

export function tagPlays(db: Db, input: { accountId: string; cardIds: readonly string[]; setupId: string; at: string; written: WrittenBy }): Tagged {
  const write = db.prepare(
    `UPDATE cards SET setup_id = @setupId, updated_at = @at
      WHERE id = @id AND account_id = @accountId AND kind IN (${TAKES_A_PLAY}) AND setup_id IS NULL
        AND (leg_index IS NULL OR leg_index = 1) AND ${visible('live')}`,
  )
  return db.transaction((): Tagged => {
    if (db.prepare('SELECT 1 FROM setups WHERE id = ?').get(input.setupId) === undefined) throw new PlayRefused(`there is no setup ${input.setupId}`)
    const tagged: string[] = []
    const skipped: string[] = []
    for (const id of new Set(input.cardIds)) {
      const before = getCard(db, id)
      if (before === null || write.run({ id, setupId: input.setupId, at: input.at, accountId: input.accountId }).changes !== 1) {
        skipped.push(id)
        continue
      }
      const after = getCard(db, id)
      if (after !== null) appendRevision(db, { card: after, written: input.written, at: input.at, before })
      tagged.push(id)
    }
    return { tagged, skipped }
  })()
}
