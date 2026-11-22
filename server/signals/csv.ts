import fs from 'node:fs'
import path from 'node:path'

import { brokerStampIso } from '../../shared/broker-clock.ts'
import type { SignalHistoryRow } from '../../shared/schemas/signal-history.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { localDateTime } from '../../shared/time.ts'
import { csvOf } from '../analytics/csv.ts'
import { AnalyticsRefused, refuseJournalFolder } from '../export/journal-folder.ts'
import type { Db } from '../db/connection.ts'
import { folderOf } from '../domain/day-export/names.ts'
import { writeFolderWhole } from '../export/write-package.ts'
import { getAccount, listAccounts } from '../repository/accounts.ts'

/**
 * **«سیگنال‌های سایه» as one CSV** (SIG-HIST-1 item 4, D-1076): one row per signal of the range, the same lines the day's
 * list and «آمار» read (`signalHistoryOf`). Written whole into a folder of its own in the folder he picked, by the stats
 * export's own rules — never inside a journal's data folder (`refuseJournalFolder`), a temporary folder renamed into
 * place (`writeFolderWhole`), `trades.csv`'s quoting and formula guard (`csvOf`). Reads only from the journal.
 *
 * **The columns are the contract** (C6): stable names, a new fact a new column, never a renamed one. Money and R are
 * whole numbers in their stored units (`_minor`, `_hundredths`), never a decimal string; an empty cell is null, never 0.
 * `broker_day` is the rule's day (the range is filtered by it); `local_day` and `local_time` are his clock's.
 */
export const SHADOW_CSV = 'shadow_signals.csv'

export const SHADOW_COLUMNS = [
  'signal_id', 'broker_day', 'broker_time', 'local_day', 'local_time', 'symbol', 'side', 'structure', 'news', 'price_scale',
  'e1_scaled', 'sl_scaled', 'tp_scaled', 'outcome', 'day_rule', 'bt_net_minor', 'bt_r_hundredths', 'action', 'plan_card_id',
  'trade_card_id', 'real_state', 'real_net_minor', 'real_r_hundredths',
] as const

export function shadowCsvRows(signals: readonly Signal[], history: readonly SignalHistoryRow[]): (string | null)[][] {
  const lines = new Map(history.map((line) => [line.signal_id, line]))
  return signals.map((signal) => {
    const line = lines.get(signal.id)
    const verdict = line?.verdict
    const judged = verdict?.state === 'JUDGED' ? verdict : null
    const real = line?.real
    const local = localDateTime(new Date((signal.signal_time - signal.broker_offset_minutes * 60) * 1000).toISOString())
    return [
      signal.id, signal.broker_day, brokerStampIso(signal.signal_time).slice(11, 16), local.slice(0, 10), local.slice(11, 16),
      signal.symbol, signal.side, signal.context_in_force, signal.news_blocked === null ? null : String(signal.news_blocked),
      String(signal.price_scale), String(signal.e1_scaled), String(signal.sl_scaled), String(signal.tp_scaled),
      judged !== null ? judged.outcome : verdict === undefined ? null : verdict.state === 'UNWALKABLE' ? verdict.reason : verdict.state,
      judged?.day_rule ?? null, judged === null ? null : String(judged.net_minor), judged === null ? null : String(judged.r_hundredths),
      line?.action ?? null, line?.plan_card_id ?? null, line?.trade_card_id ?? null, real?.state ?? null,
      real?.state === 'CLOSED' ? String(real.net_minor) : null,
      real?.state === 'CLOSED' && real.r_hundredths !== null ? String(real.r_hundredths) : null,
    ]
  })
}

export interface ShadowExport {
  readonly db: Db
  readonly accountId: string
  readonly from: string
  readonly to: string
  readonly exportRoot: string
  readonly tempName: string
  /** The journal's own data folder, which no export is ever written into. */
  readonly protectedRoot?: string
  readonly lines: (signals: readonly Signal[]) => readonly SignalHistoryRow[]
  readonly signals: readonly Signal[]
}

export function exportShadowSignals(request: ShadowExport): { readonly folder: string; readonly rows: Readonly<Record<string, number>> } {
  const root = refuseJournalFolder(request.exportRoot, request.protectedRoot)
  const account = getAccount(request.db, request.accountId)
  if (account === null) throw new AnalyticsRefused(`refused: this journal has no account ${request.accountId}`)
  const name = `shadow-signals-${folderOf(account, listAccounts(request.db))}-${request.to}`
  const rows = shadowCsvRows(request.signals, request.lines(request.signals))
  fs.mkdirSync(root, { recursive: true })
  writeFolderWhole(root, name, request.tempName, (temporary) => {
    fs.writeFileSync(path.join(temporary, SHADOW_CSV), csvOf(SHADOW_COLUMNS, rows), 'utf8')
  })
  return { folder: path.join(root, name), rows: { shadow_signals: rows.length } }
}
