import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { daySymbols } from '../../shared/day-context/day-symbols.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { getContextProposal } from './context-proposals.ts'
import { listDayContexts } from './day-contexts.ts'
import { daySymbolFor, definedSymbolsInOrder } from './latest-symbol.ts'
import { listPrepRunsOfDay } from './prep.ts'

/**
 * **The symbols a broker day has, read from the journal** (DAY-SYMBOLS-1, D-1218): the facts `daySymbols` weighs. They are
 * the day's proposal, its prep runs, its calls and its live cards, then the 2026-10-28 rule and the account's definitions.
 * No guard state is read: an http route reading it would be a new edge (plan §1.3, scope-warden's cut 3).
 */
export function daySymbolsOf(db: Db, account: Account, day: string): string[] {
  return daySymbols({
    proposal: getContextProposal(db, account.id, day)?.symbol ?? null,
    named: [
      ...listPrepRunsOfDay(db, account.id, day).map((run) => run.symbol),
      ...listDayContexts(db, account.id, day).map((call) => call.symbol),
      ...cardSymbolsOfDay(db, account.id, day),
    ],
    latest: daySymbolFor(db, account),
    defined: definedSymbolsInOrder(db, account.id),
  })
}

/** The symbols the tab's live TRADE, PLAN and ANALYSIS cards name; an analysis names its `analysis_symbol`. */
function cardSymbolsOfDay(db: Db, accountId: string, day: string): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT coalesce(analysis_symbol, symbol) AS symbol FROM cards
        WHERE account_id = ? AND day = ? AND kind IN (?, ?, ?) AND coalesce(analysis_symbol, symbol) IS NOT NULL
          AND ${visible('live')}`,
    )
    .all(accountId, day, CARD_KINDS.TRADE.id, CARD_KINDS.PLAN.id, CARD_KINDS.ANALYSIS.id) as { symbol: string }[]
  return rows.map((row) => row.symbol)
}
