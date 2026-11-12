import { describe, expect, it } from 'vitest'

import { PlanBuildFactsSchema } from '../../../shared/plan-build/facts.ts'
import type { PrepLevelRow, PrepRunRow } from '../../../shared/schemas/prep.ts'
import { prepFactsOf } from './prep-facts.ts'

const RUN: PrepRunRow = {
  id: '11111111-1111-4111-8111-111111111111', account_id: '22222222-2222-4222-8222-222222222222', broker_day: '2026-11-09', symbol: 'XAUUSD',
  label: 'DOWN', ratio_bp: -8210, move_atr_hundredths: 1240, atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: '2026-11-09T09:30:00',
  imported_at: '2026-11-09T10:00:05+03:30', source: 'indicator', card_id: '33333333-3333-4333-8333-333333333333', close_last_scaled: 406_120,
}
const level = (kind: PrepLevelRow['kind'], price: number, touches: number | null): PrepLevelRow => ({ run_id: RUN.id, kind, price_scaled: price, touches_48h: touches })
const LEVELS = [level('PDH', 410_705, 2), level('PDL', 402_589, 0), level('OR-H', 413_419, 2), level('OR-L', 405_382, 1), level('MM', 397_268, null), level('RN-ABOVE', 410_000, null)]

describe('the facts of a prep level’s plan (R1, R2)', () => {
  it('enters at the level, on the trend’s side, with the stop and target left for the trigger and their figures beside', () => {
    const facts = prepFactsOf({ run: RUN, levels: LEVELS, item: 2, trend: 'DOWN', priceScale: 100 })
    expect(facts).toEqual({
      symbol: 'XAUUSD', price_scale: 100, direction: 'SHORT', atr_scaled: null,
      entry: { source: 'OR_HIGH', scaled: 413_419, low: 413_419, high: 413_419 }, refused_figure: null, candidates: [],
      proposal: null, chosen_grade: null, trigger: null, analysis_card_id: RUN.card_id,
      after_trigger: {
        kind: 'OR-H', touches_48h: 2, play: 'PLAY_1', atr1_scaled: 162, atr5_scaled: 427, structural_scaled: 397_268, close_scaled: 406_120,
        levels: [{ kind: 'PDH', scaled: 410_705 }, { kind: 'PDL', scaled: 402_589 }, { kind: 'OR-H', scaled: 413_419 }, { kind: 'OR-L', scaled: 405_382 }],
      },
    })
    expect(PlanBuildFactsSchema.safeParse(facts).success).toBe(true)
  })

  it('names PDH and PDL as the day’s high and low, and fades them on a range day', () => {
    const pdh = prepFactsOf({ run: RUN, levels: LEVELS, item: 0, trend: 'RANGE', priceScale: 100 })
    const pdl = prepFactsOf({ run: RUN, levels: LEVELS, item: 1, trend: 'RANGE', priceScale: 100 })
    expect([pdh?.entry?.source, pdh?.direction, pdh?.after_trigger?.play]).toEqual(['PREV_DAY_HIGH', 'SHORT', 'PLAY_2'])
    expect([pdl?.entry?.source, pdl?.direction]).toEqual(['PREV_DAY_LOW', 'LONG'])
  })

  it('has no structural target without an MM, and no facts for an item past the four or a run with no card', () => {
    expect(prepFactsOf({ run: RUN, levels: LEVELS.slice(0, 4).concat(LEVELS.slice(5)), item: 3, trend: 'UP', priceScale: 100 })?.after_trigger?.structural_scaled).toBeNull()
    expect(prepFactsOf({ run: RUN, levels: LEVELS, item: 4, trend: 'UP', priceScale: 100 })).toBeNull()
    expect(prepFactsOf({ run: { ...RUN, card_id: null }, levels: LEVELS, item: 0, trend: 'UP', priceScale: 100 })).toBeNull()
  })
})
