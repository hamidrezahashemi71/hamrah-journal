import { definitionFor } from '../../shared/instrument-definition.ts'
import { prepDayFactOf, prepSideOf } from '../../shared/prep/rules.ts'
import type { PrepCardView } from '../../shared/prep/view.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { isTradablePrepKind } from '../../shared/schemas/prep.ts'
import type { Db } from '../db/connection.ts'
import { isPlan } from '../domain/day-review/input.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listPrepLevels, prepRunsOfCards } from '../repository/prep.ts'
import { prepBeside } from './read.ts'

/**
 * **The day read's prep cards** (PREP-1, D-940, D-942) — for every card of the day that a run made, what sits under it.
 * One query for the day's runs, then each run's levels and SIG-A's row (one card a day, in practice). The day fact's
 * plans are the day's own #plan cards on screen, not deleted ones — the same cards the day shows.
 */
export function prepCardsOf(db: Db, accountId: string, dayCards: readonly Card[]): Record<string, PrepCardView> {
  const runs = prepRunsOfCards(db, dayCards.map((card) => card.id))
  if (runs.length === 0) return {}
  const instruments = listInstruments(db, accountId)
  const plans = dayCards.filter((card) => card.deleted_at === null && isPlan(card)).length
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
      cross: beside.cross, trend: beside.trend, levels, confirmed_at: run.confirmed_at,
      fact: prepDayFactOf({ confirmed: run.confirmed_at !== null, contextCalled: beside.called, plans }),
    }
  }
  return views
}
