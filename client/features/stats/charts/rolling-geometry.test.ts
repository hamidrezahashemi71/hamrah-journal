import { describe, expect, it } from 'vitest'

import type { RollingPoint } from '../../../../shared/schemas/stats-expectancy.ts'
import { SIZE } from './geometry.ts'
import { drawRolling } from './rolling-geometry.ts'

/**
 * **The rolling chart's projection** (STATS-1C A3, D-986): whole pixels, one axis in the unit chosen with zero in view,
 * trades left to right, a window with no R breaking the R line rather than drawn at 0. Red-proofs, each against this file
 * alone: zero left out of the range; an unknown R drawn as 0.
 */
const point = (k: number, net: number, r: number | null): RollingPoint => ({ k, day: '2026-11-02', mean: { net_minor: net, r_hundredths: r, r_n: r === null ? 0 : 20 } })

describe('drawRolling', () => {
  it('draws nothing before the shorter window is full, nor in R when no window has an R', () => {
    expect(drawRolling([], [], 'money')).toBeNull()
    expect(drawRolling([point(20, 100, null)], [], 'r')).toBeNull()
  })

  it('keeps zero in view, and runs the trades left to right in whole pixels', () => {
    const drawing = drawRolling([point(20, 300, 40), point(21, 100, 10), point(22, 200, 20)], [], 'money')
    expect(drawing?.yTicks.map((tick) => tick.value)).toEqual([300, 0])
    expect(drawing?.zeroY).toBe(SIZE.height - SIZE.bottom)
    expect(drawing?.xTicks.map((tick) => tick.x)).toEqual([SIZE.left, SIZE.width - SIZE.right])
    // 170 px of plot over 3.00: 1.00 sits 113 px under the top (113.3), 2.00 57 px (56.7); trade 21 halfway along 480 px.
    expect(drawing?.w20).toEqual([`${String(SIZE.left)},${String(SIZE.top)} 312,121 ${String(SIZE.width - SIZE.right)},65`])
  })

  it('breaks the R line at a window with no R, never drawing it at 0', () => {
    const drawing = drawRolling([point(20, 300, 40), point(21, 100, null), point(22, 200, -20)], [], 'r')
    expect(drawing?.w20).toHaveLength(2)
    expect(drawing?.yTicks.map((tick) => tick.value)).toEqual([40, 0, -20])
  })

  it('hands each trade of the shorter window as a column: its x, and each line’s y there or null (UX-13 item 5)', () => {
    const drawing = drawRolling([point(20, 300, 40), point(21, 100, null), point(22, 200, -20)], [point(21, 150, 15), point(22, 250, 25)], 'r')
    expect(drawing?.columns.map((column) => column.k)).toEqual([20, 21, 22])
    expect(drawing?.columns.map((column) => column.x)).toEqual([SIZE.left, 312, SIZE.width - SIZE.right])
    expect(drawing?.columns[1]?.w20, 'no R: no ring, never one at 0').toBeNull()
    expect(drawing?.columns[0]?.w50, 'the longer window not full yet').toBeNull()
    // 170 px of plot over 0.60R (0.40 to −0.20): the longer window's 0.25R sits 43 px under the top (42.5).
    expect(drawing?.columns[2]?.w50).toBe(SIZE.top + 43)
    expect(drawing?.columns[0]?.w20, 'the top of the range').toBe(SIZE.top)
  })
})
