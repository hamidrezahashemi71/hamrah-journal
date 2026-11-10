import { definitionFor } from '../../shared/instrument-definition.ts'
import { prepSideOf } from '../../shared/prep/rules.ts'
import type { PrepCardView } from '../../shared/prep/view.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { isTradablePrepKind } from '../../shared/schemas/prep.ts'
import type { Db } from '../db/connection.ts'
import { getDayRoutine } from '../repository/day-routines.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listPrepLevels, prepRunsOfCards } from '../repository/prep.ts'
import { prepBeside } from './read.ts'

/**
 * **The day read's prep cards** (PREP-1, D-940) — for every card of the day that a run made, what sits under it. One
 * query for the day's runs, then each run's levels, SIG-A's row and his «تأیید پرپ» — the day's routine row's since
 * SMB7-C (0062, S2): the press is one fact in one place, on the run's own broker day.
 */
export function prepCardsOf(db: Db, accountId: string, dayCards: readonly Card[]): Record<string, PrepCardView> {
  const runs = prepRunsOfCards(db, dayCards.map((card) => card.id))
  if (runs.length === 0) return {}
  const instruments = listInstruments(db, accountId)
  const views: Record<string, PrepCardView> = {}
  for (const run of runs) {
    const scale = definitionFor(instruments, run.symbol)?.price_scale
    if (run.card_id === null || run.account_id !== accountId || scale === undefined) continue
    const beside = prepBeside(db, run)
    const levels = listPrepLevels(db, run.id).flatMap((level) => {
      const { kind, touches_48h: touches } = level
      return isTradablePrepKind(kind) && touches !== null ? [{ kind, price_scaled: level.price_scaled, touches_48h: touches, side: prepSideOf(kind, beside.trend.trend) }] : []
    })
    views[run.card_id] = {
      run_id: run.id, symbol: run.symbol, broker_day: run.broker_day, price_scale: scale, label: run.label, ratio_bp: run.ratio_bp,
      move_atr_hundredths: run.move_atr_hundredths,
      record: beside.record === null ? null : { label: beside.record.label, ratio_bp: beside.record.ratio_bp, move_atr_hundredths: beside.record.move_atr_hundredths },
      cross: beside.cross, trend: beside.trend, levels, confirmed_at: getDayRoutine(db, run.account_id, run.broker_day)?.prep_confirmed_at ?? null,
    }
  }
  return views
}
