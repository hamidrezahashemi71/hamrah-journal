import type { ExitReason } from '../../shared/schemas/exit-facts.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The one write that puts an exit fact on a card already in the journal** (EXIT-PRICE part 1, D-463) — the
 * backfill's. The day sync and the automatic recording never come here: they write the three with the card, when
 * they create it, and never afterwards (D-461).
 *
 * **Blank-only, in the SQL** (`card-stops.ts`'s pattern; D-323's "guards twice"). Each statement names the ticket the
 * plan read the deal by and says `IS NULL` for what it fills, so a value already there is never replaced whatever the
 * caller sends, and a card that no longer holds that ticket is not written at all. The price and its scale are one
 * statement: 0024's CHECK holds them null together, and one without the other would be refused anyway.
 *
 * No `visible('live')`: a result he deleted is filled too, so that restoring it brings back a whole card (D-218).
 * `updated_at` moves, as it does for every other blank fill — the row did change.
 */
export interface ExitFactsFill {
  readonly id: string
  readonly ticket: string
  readonly price: { readonly exit_price_scaled: number; readonly exit_price_scale: number } | null
  readonly reason: ExitReason | null
}

export interface ExitFactsFilled {
  readonly prices: number
  readonly reasons: number
}

/** One transaction for the whole list: either every fill the plan named lands, or none does. */
export function fillExitFacts(db: Db, fills: readonly ExitFactsFill[], updatedAt: string): ExitFactsFilled {
  const price = db.prepare(
    `UPDATE cards SET exit_price_scaled = @exit_price_scaled, exit_price_scale = @exit_price_scale, updated_at = @updatedAt
      WHERE id = @id AND mt5_ticket = @ticket AND exit_price_scaled IS NULL AND exit_price_scale IS NULL`,
  )
  const reason = db.prepare(
    `UPDATE cards SET exit_reason = @reason, updated_at = @updatedAt
      WHERE id = @id AND mt5_ticket = @ticket AND exit_reason IS NULL`,
  )

  return db.transaction((): ExitFactsFilled => {
    let prices = 0
    let reasons = 0
    for (const one of fills) {
      if (one.price !== null) prices += price.run({ id: one.id, ticket: one.ticket, updatedAt, ...one.price }).changes
      if (one.reason !== null) reasons += reason.run({ id: one.id, ticket: one.ticket, updatedAt, reason: one.reason }).changes
    }
    return { prices, reasons }
  })()
}

/** How many cards hold an exit fact — what the pre-backfill image is checked against (`backfill-exit-price-cli.ts`). */
export function countExitFacts(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS filled FROM cards WHERE exit_price_scaled IS NOT NULL OR exit_reason IS NOT NULL').get() as { filled: number }
  return row.filled
}

/**
 * **What a copy of the journal must hold to be the journal as it was** — its cards, its images and the exit facts
 * among them, as one comparable line. The exit-fact count alone is zero on the first run, which any openable database
 * would match; the row counts are what say the copy is whole (`data-integrity-reviewer`, N2).
 */
export function journalShape(db: Db): string {
  const cards = db.prepare('SELECT (SELECT COUNT(*) FROM cards) AS cards, (SELECT COUNT(*) FROM card_images) AS images').get() as { cards: number; images: number }
  return `${String(cards.cards)} cards, ${String(cards.images)} images, ${String(countExitFacts(db))} with an exit fact`
}

/** Whether migration 0024 has been applied to this journal: the backfill refuses, naming `pnpm db:migrate`, when not. */
export function hasExitColumns(db: Db): boolean {
  const names = (db.prepare("SELECT name FROM pragma_table_info('cards')").all() as { name: string }[]).map((row) => row.name)
  return names.includes('exit_price_scaled') && names.includes('exit_price_scale') && names.includes('exit_reason')
}
