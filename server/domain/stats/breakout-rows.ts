import type { BucketFigures } from '../../../shared/breakout/buckets.ts'
import { BreakoutOutcomeSchema, type BreakoutOutcome } from '../../../shared/schemas/breakout.ts'
import { hundredths, integer, required, rowsOfView, StatsRefused, type Table } from './read-cells.ts'

/**
 * **A row of `v_breakouts` as BRK-3 reads it** (STATS-1B, D-907) — BRK-1's snapshot of a #plan or #trade, and BRK-2's
 * outcome beside it, in the units the export prints them. Which rows are plans is read from `v_plans_enriched`'s ids,
 * never from a kind name (CLAUDE.md rule 7).
 */
export interface BreakoutRow extends BucketFigures {
  readonly card_id: string
  readonly journal_day: string
  /** BRK-2's stamp; null while not stamped (a #trade, a plan whose day is not over, one with no stop). */
  readonly outcome: BreakoutOutcome | null
}

/** BRK-2's verdicts of a plan whose entry was reached — FOLLOWED ÷ these is the follow-through rate (BRK-3, IDEA). */
const TRIGGERED: readonly BreakoutOutcome[] = ['FAILED', 'FOLLOWED', 'STOPPED']
export const wasTriggered = (row: BreakoutRow): boolean => row.outcome !== null && TRIGGERED.includes(row.outcome)

export function breakoutRows(tables: readonly Table[]): BreakoutRow[] {
  return rowsOfView(tables, 'v_breakouts').map((cell) => {
    const outcome = cell('brk_outcome')
    const parsed = outcome === null ? null : BreakoutOutcomeSchema.safeParse(outcome)
    if (parsed !== null && !parsed.success) throw new StatsRefused(`not a breakout outcome: ${outcome ?? ''}`)
    return {
      card_id: required(cell('card_id'), 'card_id'),
      journal_day: required(cell('journal_day'), 'journal_day'),
      compression_bp: integer(cell('brk_compression_bp')),
      touch_count: integer(cell('brk_touch_count')),
      approach: cell('brk_approach'),
      session: cell('brk_session'),
      room_r_hundredths: hundredths(cell('brk_room_r')),
      news_minutes: integer(cell('brk_news_minutes')),
      outcome: parsed === null ? null : parsed.data,
    }
  })
}
