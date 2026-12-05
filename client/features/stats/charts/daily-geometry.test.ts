import { describe, expect, it } from 'vitest'

import type { DailyPoint } from '../../../../shared/schemas/stats-layout.ts'
import { drawDaily } from './daily-geometry.ts'
import { SIZE } from './geometry.ts'

/**
 * **The daily P&L's projection** (STATS-1C B2, D-987): bars grow from zero on one axis with the running total, in whole
 * pixels, a bar never wider than 24 px, a day nothing closed drawing no bar. Red-proofs, each against this file alone: a
 * loss's bar drawn above zero; a day with no close drawn as a 0 bar.
 */
const money = (net: number, r: number | null) => ({ net_minor: net, r_hundredths: r, r_n: r === null ? 0 : 1 })
const day = (index: number, total: ReturnType<typeof money> | null, cumulative: ReturnType<typeof money>): DailyPoint => ({ day: `2026-10-2${String(index)}`, total, cumulative })

describe('drawDaily', () => {
  it('hands each day as a column, a day nothing closed among them: its x and the running total’s y (UX-13 item 5)', () => {
    const drawing = drawDaily([day(0, money(300, 30), money(300, 30)), day(1, null, money(300, null)), day(2, money(-100, -10), money(200, 20))], 'r')
    expect(drawing?.columns.map((column) => column.x)).toEqual(drawing?.columns.map((_, index) => SIZE.left + Math.round(((2 * index + 1) * (SIZE.width - SIZE.left - SIZE.right)) / 6)))
    expect(drawing?.columns[0]?.cumulative).toBe(SIZE.top)
    expect(drawing?.columns[1]?.cumulative, 'no R: no ring, never one at 0').toBeNull()
    expect(drawing?.columns[2]?.cumulative).not.toBeNull()
  })

  it('grows a win up from zero and a loss down from it, on the axis the running total shares', () => {
    const drawing = drawDaily([day(0, money(300, 30), money(300, 30)), day(1, money(-100, -10), money(200, 20))], 'money')
    if (drawing === null) throw new Error('no drawing')
    const [win, loss] = drawing.bars
    expect(drawing.yTicks.map((tick) => tick.value)).toEqual([300, 0, -100])
    expect(win?.y).toBe(SIZE.top)
    expect((win?.y ?? 0) + (win?.height ?? 0)).toBe(drawing.zeroY)
    expect(loss?.y).toBe(drawing.zeroY)
    expect(loss?.height).toBeGreaterThan(0)
    expect(drawing.bars.every((bar) => bar.width <= 24 && Number.isInteger(bar.x))).toBe(true)
    expect(drawing.cumulative).toHaveLength(1)
  })

  it('draws no bar on a day nothing closed, and breaks the R line where the running total has no R', () => {
    const drawing = drawDaily([day(0, null, money(0, null)), day(1, money(200, 20), money(200, 20))], 'r')
    expect(drawing?.bars.map((bar) => bar.day)).toEqual(['2026-10-21'])
    expect(drawing?.cumulative).toHaveLength(1)
    expect(drawDaily([], 'money')).toBeNull()
    expect(drawDaily([day(0, money(5, null), money(5, null))], 'r')).toBeNull()
    // No day closed a trade (the OPT fixture's seven open trades): nothing to draw, not a line pinned at 0.
    expect(drawDaily([day(0, null, money(0, null)), day(1, null, money(0, null))], 'money')).toBeNull()
  })
})
