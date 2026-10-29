import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **The symbol of the account's latest live #trade or #plan** — the one the morning card is about (AI-1B, the owner's
 * ruling of 2026-10-28), or null when no such card names one. Latest by when it happened, then by when it was written.
 * Its own file: `cards.ts` and `instruments.ts` are both at the length ceiling.
 */
export function latestCardSymbol(db: Db, accountId: string): string | null {
  const row = db
    .prepare(
      `SELECT symbol FROM cards
        WHERE account_id = ? AND kind IN (?, ?) AND symbol IS NOT NULL
          AND ${visible('live')}
        ORDER BY unixepoch(occurred_at) DESC, unixepoch(created_at) DESC
        LIMIT 1`,
    )
    .get(accountId, CARD_KINDS.TRADE.id, CARD_KINDS.PLAN.id) as { symbol: string } | undefined
  return row?.symbol ?? null
}
