import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { EXCURSION_COLUMNS, ExcursionFactsSchema, type ExcursionFacts } from '../../shared/schemas/excursion-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **The one write that puts an excursion on a `#trade`** (EXIT-PRICE part 2, D-475) — after the position's last exit,
 * by the day sync, the automatic recording, or the owner's one-time backfill. All three come here and nowhere else.
 *
 * **Empty → value, once, and all four in one statement** (`card-stops.ts`'s pattern; D-323's "guards twice"). The
 * UPDATE names the ticket the reading was made for and says `IS NULL`, so a card already holding its figures is never
 * re-read into a different answer — bars are the broker's to revise or to drop, and the first reading is the record —
 * and a card that no longer holds that ticket is not written at all. 0026 holds the four null together, so one
 * statement is also the only shape the table would take.
 *
 * No `visible('live')`: the backfill fills a trade he deleted too, so that restoring it brings back a whole card
 * (D-218); the sync's pass only ever names live cards, because it finds them through the filtered reads.
 * `updated_at` moves, as it does for every other blank fill — the row did change.
 */
/**
 * **Which kinds hold an excursion is the registry's to say**: the ones whose payload declares the column. Read off it
 * rather than named here (ARCHITECTURE.md §3), and interpolated as a constant list — never input.
 */
const HOLDS_AN_EXCURSION = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, EXCURSION_COLUMNS[0])).map((kind) => `'${kind.id}'`).join(', ')

export interface ExcursionFill {
  readonly id: string
  /** The opening deal the card must still hold. */
  readonly ticket: string
  readonly facts: ExcursionFacts
}

/** One transaction for the whole list. Returns how many cards were written — a card already filled counts as none. */
export function fillExcursions(db: Db, fills: readonly ExcursionFill[], updatedAt: string): number {
  const write = db.prepare(
    `UPDATE cards SET mfe_price_scaled = @mfe_price_scaled, mae_price_scaled = @mae_price_scaled,
            avg_exit_price_scaled = @avg_exit_price_scaled, excursion_timeframe = @excursion_timeframe, updated_at = @updatedAt
      WHERE id = @id AND mt5_ticket = @ticket AND kind IN (${HOLDS_AN_EXCURSION}) AND symbol IS NOT NULL
        AND mfe_price_scaled IS NULL AND mae_price_scaled IS NULL AND avg_exit_price_scaled IS NULL AND excursion_timeframe IS NULL`,
  )
  return db.transaction((): number => {
    let written = 0
    for (const one of fills) {
      // Through the schema first: a figure the table would refuse is a refusal here, by name, before anything is written.
      written += write.run({ id: one.id, ticket: one.ticket, updatedAt, ...ExcursionFactsSchema.parse(one.facts) }).changes
    }
    return written
  })()
}

/**
 * **Every `#trade` the backfill could fill**: one MetaTrader reported, of this account, holding no excursion yet —
 * deleted ones too. The sync's pass does not read through here; it starts from the day's own cards.
 */
export function listTradesWithoutExcursion(db: Db, accountId: string): Card[] {
  const rows = db.prepare(
    `SELECT ${COLUMNS} FROM cards
      WHERE account_id = ? AND kind IN (${HOLDS_AN_EXCURSION}) AND mt5_ticket IS NOT NULL AND mfe_price_scaled IS NULL
      ORDER BY day, occurred_at, id`,
  ).all(accountId)
  return rows.map(cardOfRow)
}

/**
 * **The live `#trade`s of these positions that hold no excursion yet** — what the sync's pass reads after a close. A
 * trade is found by its opening deal's ticket, or by the position it opened: the second is what finds a trade whose
 * opening deal is older than the deals in hand. One he deleted is not read: the pass never writes a deleted card.
 */
export function listBlankTradesOfPositions(db: Db, accountId: string, openingTickets: readonly string[], positionTickets: readonly string[]): Card[] {
  if (openingTickets.length + positionTickets.length === 0) return []
  const marks = (list: readonly string[]): string => (list.length === 0 ? 'NULL' : list.map(() => '?').join(', '))
  const rows = db.prepare(
    `SELECT ${COLUMNS} FROM cards
      WHERE account_id = ? AND kind IN (${HOLDS_AN_EXCURSION}) AND mt5_ticket IS NOT NULL AND mfe_price_scaled IS NULL AND ${visible('live')}
        AND (mt5_ticket IN (${marks(openingTickets)}) OR mt5_position_ticket IN (${marks(positionTickets)}))
      ORDER BY day, occurred_at, id`,
  ).all(accountId, ...openingTickets, ...positionTickets)
  return rows.map(cardOfRow)
}

/** How many cards hold an excursion — what the pre-backfill image is checked against, beside the row counts. */
export function countExcursions(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS filled FROM cards WHERE mfe_price_scaled IS NOT NULL').get() as { filled: number }
  return row.filled
}

/** Whether migration 0026 has been applied to this journal: the backfill refuses, naming `pnpm db:migrate`, when not. */
export function hasExcursionColumns(db: Db): boolean {
  const names = (db.prepare("SELECT name FROM pragma_table_info('cards')").all() as { name: string }[]).map((row) => row.name)
  return EXCURSION_COLUMNS.every((column) => names.includes(column))
}
