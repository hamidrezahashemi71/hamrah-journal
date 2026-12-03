import { judgeLevelWrite, type LevelWriteRefusal } from '../domain/chart-levels/set.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { ChartLevelRow, ChartLevelsWrite } from '../../shared/schemas/chart-level.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import type { Db } from '../db/connection.ts'
import { headerCallVerdict } from '../http/account-broker-day.ts'
import { chartLevelsByIds, insertChartLevel, listLevelsOnFile, nextLevelPosition, updateChartLevel } from '../repository/chart-levels.ts'
import { listInstruments } from '../repository/instruments.ts'

/**
 * **One write of his levels, applied** (CHART-1, the plan's §2.1; D-1129): the day checked against the header's, the
 * symbol against the account's instruments, then — in ONE transaction — the rows it names and the rows on the file read,
 * the write judged (`judgeLevelWrite`, pure), and every insert and update made, or none. The file is the route's to write,
 * after this returns.
 */
export type LevelWriteAnswer =
  | LevelWriteRefusal
  | { readonly refused: 'NOT_TODAY' | 'NO_CLOCK' }
  | { readonly refused: 'NOT_AN_INSTRUMENT'; readonly symbol: string }
  | { readonly rows: readonly ChartLevelRow[] }

export function writeLevels(db: Db, account: Account, write: ChartLevelsWrite, instant: Date): LevelWriteAnswer {
  const verdict = headerCallVerdict(db, account, write.day, instant)
  if (verdict !== 'OK') return { refused: verdict }
  const instrument = definitionFor(listInstruments(db, account.id), write.symbol)
  if (instrument === null) return { refused: 'NOT_AN_INSTRUMENT', symbol: write.symbol }
  const ids = [...write.add.map((add) => add.id), ...write.change.map((change) => change.id), ...write.remove, ...write.revive]
  return db.transaction((): LevelWriteAnswer => {
    const judged = judgeLevelWrite(write, {
      accountId: account.id, symbol: write.symbol, today: write.day, priceScale: instrument.price_scale, now: instant.toISOString(),
      named: chartLevelsByIds(db, ids), onFile: listLevelsOnFile(db, account.id, write.symbol, write.day), nextPosition: nextLevelPosition(db, account.id, write.symbol),
    })
    if ('refused' in judged) return judged
    for (const row of judged.inserts) insertChartLevel(db, row)
    for (const row of judged.updates) updateChartLevel(db, row)
    return { rows: listLevelsOnFile(db, account.id, write.symbol, write.day) }
  })()
}
