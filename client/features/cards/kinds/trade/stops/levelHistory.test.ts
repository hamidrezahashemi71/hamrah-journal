import { describe, expect, it } from 'vitest'

import { levelTimeline, type TimelineTrade } from '../../../../../../shared/level-moves/timeline.ts'
import { historyItems } from './levelHistory.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **What the stop history says, step by step** (STOP-HIST-1). Red-proofs, each run against this file alone: «قفل» on a
 * stop still at risk; the R of a widening shown as its level; a tag on the initial step.
 */
const trade: TimelineTrade = { direction: 'LONG', entry_price_scaled: 4_150_000, stop_price_scaled: 4_145_541, target_price_scaled: null, close_stop_scaled: null, close_target_scaled: null }
const move = (time: string, to: number | null) => ({ level: 'SL' as const, broker_time: `2026-10-15T${time}`, price_scale: 1000, to_scaled: to })
const say = (moves: ReturnType<typeof move>[], words = fa, over: Partial<TimelineTrade> = {}) =>
  historyItems(levelTimeline({ trade: { ...trade, ...over }, priceScale: 1000, level: 'SL', moves }), 'SL', 1000, words)

describe('historyItems', () => {
  it('reads his brief’s line: the initial stop bare, then each move with its time and R — «کمتر شد» toward the entry, «قفل» past it', () => {
    expect(say([move('12:31:00', 4_148_284), move('13:05:00', 4_151_650)])).toEqual([
      { price: '4145.541', time: null, tag: null, gap: false },
      { price: '4148.284', time: '12:31', tag: { label: 'کمتر شد', r: '−0.38R', tone: 'reduced' }, gap: false },
      { price: '4151.650', time: '13:05', tag: { label: 'قفل', r: '+0.37R', tone: 'locked' }, gap: false },
    ])
  })

  it('says a stop moved away from the entry «گشاد شد» with how far it moved, in the widened tone', () => {
    expect(say([move('12:00:00', 4_144_649)])[1]?.tag).toEqual({ label: 'گشاد شد', r: '−0.20R', tone: 'widened' })
    expect(say([move('12:00:00', 4_144_649)], en)[1]?.tag?.label).toBe('widened')
  })

  it('says «ثبت نشده» for the step only the pair at close knows of, and «حذف شد» for a removal', () => {
    const items = say([move('12:00:00', null)], fa, { close_stop_scaled: 4_150_000 })
    expect(items.map((item) => [item.price, item.time, item.gap])).toEqual([['4145.541', null, false], ['حذف شد', '12:00', false], ['4150.000', 'ثبت نشده', true]])
  })

  it('keeps the price and the R Latin in Farsi', () => {
    for (const item of say([move('12:31:00', 4_151_650)])) expect(`${item.price}${item.tag?.r ?? ''}`).not.toMatch(/[۰-۹]/)
  })
})
