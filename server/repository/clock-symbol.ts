import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **The symbol a deals read samples the broker's clock from when no deal gives one** (WRAP-3-LIVE item 4, owner's
 * choice 2026-10-27, D-764): the newest card's symbol — whichever kind carries one, so no kind is named here (rule 7) —
 * and on an account with no such card, its first instrument by name. Null with neither: the clock stays unmeasured.
 *
 * Only a name to ask the terminal about; nothing is written from it, and the connector samples it only when the read
 * returned no deal (the no-widening rule, `mt5_client.py`).
 */
export function clockSymbolFor(db: Db, accountId: string): string | null {
  const card = db
    // A deleted card is not his newest: it names nothing he still keeps. By the instant, not the text: two offsets
    // (a clock moved to another zone) do not sort as text (data-integrity-reviewer, D-764).
    .prepare(`SELECT symbol FROM cards WHERE account_id = ? AND symbol IS NOT NULL AND ${visible('live')}
      ORDER BY julianday(occurred_at) DESC, created_at DESC, id DESC LIMIT 1`)
    .get(accountId) as { symbol: string } | undefined
  if (card !== undefined) return card.symbol
  const instrument = db.prepare('SELECT symbol FROM instruments WHERE account_id = ? ORDER BY symbol LIMIT 1').get(accountId) as { symbol: string } | undefined
  return instrument?.symbol ?? null
}
