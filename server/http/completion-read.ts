import type { Account } from '../../shared/schemas/account.ts'
import type { Completion } from '../../shared/schemas/completion.ts'
import { readAnalyticsAfter, tablesOf, withReadOnly } from '../analytics/read.ts'
import { completionRowsOf, noRRowsOf } from '../domain/stats/completion.ts'
import { textsOf, untaggedOf } from '../repository/card-play.ts'
import { typedMomentsOf } from '../repository/card-risk-typed.ts'

/**
 * **«تکمیل داده‌ها»'s read** (PLAYS-1B item 1, D-996): the cards of `from`…`to` a press settles (`untaggedOf`), then the
 * datasets «آمار» reads over the days that hold them — from `from`, or from an earlier leg 1 the list names — in one
 * snapshot on a read-only connection, as `reportOf` opens it; the rows are the datasets' figures for those cards
 * (`completionRowsOf`). Writes nothing. A trade's text is its plan's, a plan's its own. PLAYS-1C's second section is the
 * same snapshot's closed trades of the range with no R from a stop (`noRRowsOf`), each typed risk's moment its card's.
 */
export function completionOf(dbFile: string, account: Account, from: string, to: string): Completion {
  return withReadOnly(dbFile, (reader) => {
    const { found, datasets } = readAnalyticsAfter(reader, (db) => {
      const listed = untaggedOf(db, account.id, from, to)
      return { listed, texts: textsOf(db, listed.map((card) => card.plan_card_id ?? card.card_id)), typedAt: typedMomentsOf(db, account.id) }
    }, ({ listed }) => ({ accountId: account.id, from: listed.reduce((earliest, card) => (card.day < earliest ? card.day : earliest), from), to }))
    const tables = tablesOf(datasets)
    return { account_id: account.id, currency: account.currency, from, to, plays: completionRowsOf(tables, found.listed, found.texts), no_r: noRRowsOf(tables, from, to, found.typedAt) }
  })
}
