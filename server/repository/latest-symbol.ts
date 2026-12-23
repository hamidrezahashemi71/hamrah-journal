import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { listInstruments } from './instruments.ts'

/**
 * **The symbol of the account's latest live #trade or #plan** — the one the morning card is about (AI-1B, the owner's
 * ruling of 2026-10-28), or null when no such card names one. Latest by when it happened, then by when it was written.
 * Its own file: `cards.ts` and `instruments.ts` are both at the length ceiling.
 */
function latestCardSymbol(db: Db, accountId: string): string | null {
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

/**
 * **The symbol a day is about when nothing of the day names one** — the owner's ruling of 2026-10-28: the account's latest
 * #trade or #plan's, else its only instrument; null when neither says. The morning card reads it, and SIG-A's shadow pass
 * after the day's own proposal and its pin. In core since SCAN-1 (D-1191), moved whole from `server/ai/morning-bars.ts`
 * (`morningSymbolFor`), so a module that needs it imports no other module.
 */
export function daySymbolFor(db: Db, account: Account): string | null {
  const latest = latestCardSymbol(db, account.id)
  if (latest !== null) return latest
  const defined = listInstruments(db, account.id)
  return defined.length === 1 ? (defined[0]?.symbol ?? null) : null
}

/**
 * **The account's definitions in the order they were written** — `created_at`, then `rowid` (DAY-SYMBOLS-1, D-1216): the
 * last say of which symbol a day is about when nothing else says one. `listInstruments` is alphabetical, the picker's.
 */
export function definedSymbolsInOrder(db: Db, accountId: string): string[] {
  const rows = db.prepare("SELECT symbol FROM instruments WHERE account_id = ? ORDER BY unixepoch(created_at, 'subsec'), rowid").all(accountId) as { symbol: string }[]
  return rows.map((row) => row.symbol)
}
