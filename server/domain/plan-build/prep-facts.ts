import type { PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import { prepPlayOf, prepSideOf, type PrepTrend } from '../../../shared/prep/rules.ts'
import type { PackLevelName } from '../../../shared/schemas/plan-sources.ts'
import { TRADABLE_PREP_KINDS, type PrepLevelRow, type PrepRunRow, type TradablePrepKind } from '../../../shared/schemas/prep.ts'

/**
 * **The facts one press of «ساخت #plan» on the prep card reads** (PREP-1 item 3; the owner's rulings R1, R2; D-941).
 * Pure: everything is the indicator's run as the journal keeps it — no MetaTrader read, no figure recomputed.
 *
 *   entry       the level (PDH, PDL, OR-H, OR-L), as its own band — a day's extreme, so the structure is its price
 *   side        by rule (R2): the day's trend side, or on a range day PLAY-2's fade (`prepSideOf`)
 *   stop/target none — they wait for the trigger (R1); `after_trigger` carries what the plan's text says of them
 *
 * Null when the item names no level the run holds.
 */
const LEVEL_NAME: Readonly<Record<TradablePrepKind, PackLevelName>> = { PDH: 'PREV_DAY_HIGH', PDL: 'PREV_DAY_LOW', 'OR-H': 'OR_HIGH', 'OR-L': 'OR_LOW' }

export function prepFactsOf(input: {
  readonly run: PrepRunRow
  readonly levels: readonly PrepLevelRow[]
  readonly item: number
  readonly trend: PrepTrend
  readonly priceScale: number
}): PlanBuildFacts | null {
  const byKind = new Map(input.levels.map((one) => [one.kind, one]))
  const tradable = TRADABLE_PREP_KINDS[input.item]
  const level = tradable === undefined ? undefined : byKind.get(tradable)
  if (tradable === undefined || level === undefined || level.touches_48h === null || input.run.card_id === null) return null
  const scaled = level.price_scaled
  return {
    symbol: input.run.symbol,
    price_scale: input.priceScale,
    direction: prepSideOf(tradable, input.trend),
    atr_scaled: null,
    entry: { source: LEVEL_NAME[tradable], scaled, low: scaled, high: scaled },
    refused_figure: null,
    candidates: [],
    proposal: null,
    chosen_grade: null,
    trigger: null,
    analysis_card_id: input.run.card_id,
    after_trigger: {
      kind: tradable,
      touches_48h: level.touches_48h,
      play: prepPlayOf(input.trend),
      atr1_scaled: input.run.atr1_scaled,
      atr5_scaled: input.run.atr5_scaled,
      structural_scaled: byKind.get('MM')?.price_scaled ?? null,
      levels: TRADABLE_PREP_KINDS.flatMap((kind) => { const one = byKind.get(kind); return one === undefined ? [] : [{ kind, scaled: one.price_scaled }] }),
      close_scaled: input.run.close_last_scaled,
    },
  }
}
