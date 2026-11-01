import { analysisSymbolOf } from '../../shared/analysis-symbol.ts'
import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/** The kinds that name a priced symbol — read off the registry, never named. */
const PRICED = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, 'symbol')).map((kind) => kind.id)

/** The symbols of the account's live priced cards (#plan, #trade) filed on `day`. */
export function listDaySymbols(db: Db, accountId: string, day: string): string[] {
  const rows = db.prepare(`SELECT DISTINCT symbol FROM cards WHERE account_id = ? AND day = ? AND symbol IS NOT NULL AND kind IN (${PRICED.map(() => '?').join(', ')}) AND ${visible('live')} ORDER BY symbol`)
    .all(accountId, day, ...PRICED) as { symbol: string }[]
  return rows.map((row) => row.symbol)
}

/** **The symbol a new #analysis is written with** (D-871): Claude's answer's, else the day's one symbol, else NULL. */
export function analysisSymbolFor(db: Db, accountId: string, day: string, answerSymbol: string | null): string | null {
  return analysisSymbolOf(answerSymbol, listDaySymbols(db, accountId, day))
}
