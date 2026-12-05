import { describe, expect, it } from 'vitest'

import type { EquityPoint } from '../../../../shared/schemas/stats.ts'
import { drawDaily } from './daily-geometry.ts'
import { drawEquity, SIZE, TICK_GAP_PX } from './geometry.ts'

const point = (day: string, balance: number, extra: Partial<EquityPoint> = {}): EquityPoint => ({
  day, balance_minor: balance, equity_low_minor: balance, bound: false, peak_minor: balance, r31_floor_minor: null, r30_floor_minor: null, ...extra,
})

/** **The chart draws the report's points and computes nothing else** (UI_DESIGN_SYSTEM §6; D-900) — whole pixels, LTR. */
describe('drawEquity', () => {
  it('hands each day as a column: its x, and each line’s y there, null where that line draws none (UX-13 item 5)', () => {
    const drawing = drawEquity([point('2026-11-03', 100_000, { r30_floor_minor: 95_000 }), point('2026-11-04', 98_000, { equity_low_minor: null, peak_minor: 100_000 })])
    expect(drawing?.columns.map((column) => column.x)).toEqual([SIZE.left, SIZE.width - SIZE.right])
    expect(drawing?.columns[0]).toEqual({ x: SIZE.left, balance: SIZE.top, equity: SIZE.top, peak: SIZE.top, r31: null, r30: SIZE.height - SIZE.bottom })
    expect(drawing?.columns[1]?.equity, 'a day not known: no ring').toBeNull()
    expect(drawing?.columns[1]?.r30).toBeNull()
    // 170 px over 50.00: 980.00 sits 68 px under the top.
    expect(drawing?.columns[1]?.balance).toBe(SIZE.top + 68)
  })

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

  /**
   * **Each label once, never two on one line** (PLAYS-1C item 00, D-1000). An account with no closed trade draws a flat
   * curve: its three ticks were one value on one pixel — three labels on one spot, and React's «two children with the same
   * key, `y8`». Daily and rolling dropped a repeated value but not a shared pixel: zero and −0.50 under a +1000.00 top
   * round onto one line. Red-proof, against this file alone: the old ticks (`[top, mid, bottom]`, `new Set` by value).
   */
  it('labels a flat curve once at the middle, and never puts two labels on one line', () => {
    const flat = drawEquity([point('2026-11-03', 1_000_000), point('2026-11-04', 1_000_000)])
    const middle = SIZE.top + Math.round((SIZE.height - SIZE.top - SIZE.bottom) / 2)
    expect(flat?.yTicks).toEqual([{ y: middle, minor: 1_000_000 }])
    expect(flat?.balance).toBe(`${String(SIZE.left)},${String(middle)} ${String(SIZE.width - SIZE.right)},${String(middle)}`)

    const total = { net_minor: 100_000, r_hundredths: null, r_n: 0 }
    const daily = drawDaily([{ day: '2026-11-03', total, cumulative: total }, { day: '2026-11-04', total: { ...total, net_minor: -50 }, cumulative: { ...total, net_minor: 99_950 } }], 'money')
    const ticks = daily?.yTicks ?? []
    expect(ticks.map((tick) => tick.value)).toEqual([100_000, 0])
    ticks.slice(1).forEach((tick, index) => { expect(tick.y - (ticks[index]?.y ?? 0)).toBeGreaterThanOrEqual(TICK_GAP_PX) })
  })
})
