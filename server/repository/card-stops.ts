import type { StopFillColumn } from '../../shared/day-sync/proposal.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { Ticket } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **A `#trade` already in the journal takes the stops MetaTrader saw — into its blank columns only** (day 23C-2, D-375).
 *
 * The second write in the app that changes an existing row's broker facts (the first is `fillBlanks`, D-323), and it
 * goes one way: **empty → value, once**. Every column is written by an `UPDATE … WHERE <col> IS NULL`, so a value he
 * typed is never replaced even if a caller asked, and a column filled since the preview is left alone.
 *
 * **"Stop when set" travels with its source and its time, in one UPDATE**, guarded on the card holding neither a stop
 * nor a source: a source must never land beside a stop it did not see (0017's `stop_source_has_its_stop` and
 * `stop_time_has_its_source` hold the same at the table). Every UPDATE also names the card's ticket, so a card that
 * stopped holding the deal is not written. `NEVER_UPDATED` is untouched: the form's PATCH still cannot reach these.
 */
export interface StopFill {
  readonly card_id: string
  /** The opening deal the card must still hold. */
  readonly ticket: Ticket
  readonly values: Partial<Record<StopFillColumn, string | number>>
}

/** A stop row whose card is no longer the one the preview showed: the whole sync is refused, as a link's would be. */
export class StopFillRefused extends WriteRefused {
  override name = 'StopFillRefused'
}

/** Written together or not at all. */
const WHEN_SET = ['stop_price_scaled', 'stop_source', 'stop_set_broker_time'] as const
/** Each on its own: the target, and the two shown-only pairs. */
const ONE_BY_ONE = ['target_price_scaled', 'startup_stop_scaled', 'startup_target_scaled', 'close_stop_scaled', 'close_target_scaled'] as const

/** Every column the stop fill may write — and nothing of his: `owner-columns.integration.test.ts` holds it (session 6). */
export const STOP_FILL_COLUMNS = [...WHEN_SET, ...ONE_BY_ONE] as const

/** Every column and the revision in one transaction of its own — a savepoint inside a caller's (FIELD-1E). */
export function fillStops(db: Db, fill: StopFill, updatedAt: string, writer: WrittenBy): Card {
  return db.transaction(() => fillStopsNow(db, fill, updatedAt, writer))()
}

function fillStopsNow(db: Db, fill: StopFill, updatedAt: string, writer: WrittenBy): Card {
  const current = getCard(db, fill.card_id)
  if (current?.mt5_ticket !== fill.ticket) {
    throw new StopFillRefused(`the card ${fill.card_id} no longer holds ${fill.ticket}, so its stops are not written`)
  }

  const whenSet = WHEN_SET.every((column) => fill.values[column] !== undefined) && current.stop_price_scaled === null && current.stop_source === null
  const blanks = ONE_BY_ONE.filter((column) => fill.values[column] !== undefined && current[column] === null)
  const written = [...(whenSet ? WHEN_SET : []), ...blanks]
  if (written.length === 0) return current
  // The row as it would be, through every rule the schema holds — the stop's side of the entry included.
  CardSchema.parse({ ...current, ...Object.fromEntries(written.map((column) => [column, fill.values[column]])), updated_at: updatedAt })

  if (whenSet) {
    db.prepare(
      `UPDATE cards SET stop_price_scaled = @stop, stop_source = @source, stop_set_broker_time = @at, updated_at = @updatedAt
       WHERE id = @id AND mt5_ticket = @ticket AND ${visible('live')} AND stop_price_scaled IS NULL AND stop_source IS NULL`,
    ).run({ id: fill.card_id, ticket: fill.ticket, stop: fill.values.stop_price_scaled, source: fill.values.stop_source, at: fill.values.stop_set_broker_time, updatedAt })
  }
  for (const column of blanks) {
    // `column` is one of ONE_BY_ONE — a constant, never input.
    db.prepare(`UPDATE cards SET ${column} = @value, updated_at = @updatedAt WHERE id = @id AND mt5_ticket = @ticket AND ${visible('live')} AND ${column} IS NULL`)
      .run({ id: fill.card_id, ticket: fill.ticket, value: fill.values[column], updatedAt })
  }
  const after = getCard(db, fill.card_id) ?? current
  appendRevision(db, { card: after, written: writer, at: updatedAt, before: current })
  return after
}
