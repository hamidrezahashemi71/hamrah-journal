import { describe, expect, it } from 'vitest'

import type { EquityPoint } from '../../../../shared/schemas/stats.ts'
import { drawEquity, SIZE } from './geometry.ts'

const point = (day: string, balance: number, extra: Partial<EquityPoint> = {}): EquityPoint => ({
  day, balance_minor: balance, equity_low_minor: balance, bound: false, peak_minor: balance, r31_floor_minor: null, r30_floor_minor: null, ...extra,
})

/** **The chart draws the report's points and computes nothing else** (UI_DESIGN_SYSTEM §6; D-900) — whole pixels, LTR. */
describe('drawEquity', () => {
  it('draws nothing with no point, and one point in the middle', () => {
    expect(drawEquity([])).toBeNull()
    expect(drawEquity([point('2026-10-20', 1_000_000)])?.xTicks).toEqual([{ x: SIZE.left + 240, day: '2026-10-20' }])
  })

  it('puts the highest value at the top, the lowest at the foot, the first day at the left — in whole pixels', () => {
    const drawing = drawEquity([point('2026-10-20', 1_000_000), point('2026-10-21', 1_010_000)])
    expect(drawing?.balance).toBe(`${String(SIZE.left)},${String(SIZE.height - SIZE.bottom)} ${String(SIZE.width - SIZE.right)},${String(SIZE.top)}`)
    expect(drawing?.yTicks.map((tick) => tick.minor)).toEqual([1_010_000, 1_005_000, 1_000_000])
    for (const tick of drawing?.yTicks ?? []) expect(Number.isInteger(tick.y)).toBe(true)
  })

  it('breaks the equity line at a day not known, marks a worst-case point, and draws R30 as each day’s own level', () => {
    const drawing = drawEquity([
      point('2026-10-20', 1_000_000, { r30_floor_minor: 950_000 }),
      point('2026-10-21', 1_000_000, { equity_low_minor: null }),
      point('2026-10-22', 1_000_000, { equity_low_minor: 990_000, bound: true, r30_floor_minor: 950_000 }),
    ])
    expect(drawing?.equity).toHaveLength(2)
    expect(drawing?.bounds).toHaveLength(1)
    expect(drawing?.r30).toHaveLength(2)
    expect(drawing?.r31).toEqual([])
  })
})
