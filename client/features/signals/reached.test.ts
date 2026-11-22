import { describe, expect, it } from 'vitest'

import type { BarsRangeAnswer } from '../../../shared/schemas/bars-range.ts'
import { planText, reachedSince, sinceWindow } from './reached.ts'

/** Item 29's line (UX-11 item 29; SIG-HIST-1 item 5, D-1077): the minutes read, the walk's comparisons, the plan's text. */
const LONG = { side: 'LONG' as const, e1_scaled: 400_065, sl_scaled: 399_847, tp_scaled: 400_502, price_scale: 100 }
const SHORT = { side: 'SHORT' as const, e1_scaled: 400_000, sl_scaled: 400_900, tp_scaled: 398_200, price_scale: 100 }
const range = (low: number, high: number, price_scale = 100): BarsRangeAnswer => ({ state: 'present', price_scale, low_scaled: low, high_scaled: high, bars: 12 })

describe('the minutes read', () => {
  const signal = { signal_time: 1_763_640_000, broker_offset_minutes: 120 }
  const instantOf = (brokerSeconds: number): number => (brokerSeconds - 120 * 60) * 1000

  it('from the first bar after the key bar to the press\'s own broker minute, the forming one included', () => {
    expect(sinceWindow(signal, instantOf(signal.signal_time + 13 * 60 + 25))).toEqual({ from: signal.signal_time + 120, to: signal.signal_time + 13 * 60 })
  })

  it('nothing to read before the key bar has closed', () => {
    expect(sinceWindow(signal, instantOf(signal.signal_time + 119))).toBeNull()
    expect(sinceWindow(signal, instantOf(signal.signal_time + 120))).toEqual({ from: signal.signal_time + 120, to: signal.signal_time + 120 })
  })
})

describe('reached, by the walk\'s own comparisons', () => {
  it.each([
    ['a LONG whose low touched E1 exactly', LONG, range(400_065, 400_300), ['E1']],
    ['a LONG through E1 and the stop', LONG, range(399_800, 400_300), ['E1', 'SL']],
    ['a LONG that ran to the target without coming back', LONG, range(400_100, 400_502), ['TP']],
    ['a LONG that stayed between', LONG, range(400_066, 400_501), []],
    ['a SHORT whose high reached E1 and the stop', SHORT, range(399_500, 400_900), ['E1', 'SL']],
    ['a SHORT at its target', SHORT, range(398_200, 399_900), ['TP']],
  ] as const)('%s', (_, signal, answer, expected) => {
    expect(reachedSince(signal, answer)).toEqual(expected)
  })

  it('compares at the finer scale, never dividing a price', () => {
    expect(reachedSince(LONG, range(4_000_650, 4_003_000, 1000))).toEqual(['E1'])
    expect(reachedSince({ ...LONG, price_scale: 1000, e1_scaled: 4_000_655, sl_scaled: 3_998_470, tp_scaled: 4_005_020 }, range(400_066, 400_300))).toEqual([]) // 4000.66 above E1 4000.655
    expect(reachedSince({ ...LONG, price_scale: 1000, e1_scaled: 4_000_655, sl_scaled: 3_998_470, tp_scaled: 4_005_020 }, range(400_065, 400_300))).toEqual(['E1'])
  })

  it('no figure is no answer — not read, said apart, never "not reached"', () => {
    expect(reachedSince(LONG, { state: 'absent', reason: 'connector' })).toBeNull()
    expect(reachedSince(LONG, { state: 'unreadable' })).toBeNull()
  })
})

describe('the plan\'s text', () => {
  const line = (levels: readonly string[]): string => `By 12:14 the price had already reached ${levels.join(' · ')}`
  it('a second line only when something was reached', () => {
    expect(planText('From the shadow signal of 12:01', ['E1', 'SL'], line)).toBe('From the shadow signal of 12:01\nBy 12:14 the price had already reached E1 · SL')
    expect(planText('From the shadow signal of 12:01', [], line)).toBe('From the shadow signal of 12:01')
    expect(planText('From the shadow signal of 12:01', null, line)).toBe('From the shadow signal of 12:01')
  })
})
