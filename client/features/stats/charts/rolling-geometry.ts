import type { RollingPoint } from '../../../../shared/schemas/stats-expectancy.ts'
import type { StatsUnit } from '../unit.ts'
import { SIZE, type Mark } from './geometry.ts'

/**
 * **The rolling expectancy's drawing, in whole pixels** (STATS-1C A3, D-986) — projection only: every value is the
 * report's (UI_DESIGN_SYSTEM §6). One y-axis, in the unit chosen (money or R), zero always in view; trades left to
 * right in both languages, by their number in close order; an R not known (a window with no R) breaks its line.
 */
export interface RollingDrawing {
  readonly w20: readonly string[]
  readonly w50: readonly string[]
  readonly zeroY: number
  readonly yTicks: readonly { readonly y: number; readonly value: number }[]
  readonly xTicks: readonly { readonly x: number; readonly day: string; readonly k: number }[]
}

const plotWidth = SIZE.width - SIZE.left - SIZE.right
const plotHeight = SIZE.height - SIZE.top - SIZE.bottom

export const rollingValue = (point: RollingPoint, unit: StatsUnit): number | null => (unit === 'money' ? point.mean.net_minor : point.mean.r_hundredths)

/** Null with no point to draw — fewer trades than the shorter window, or, in R, no window with an R. */
export function drawRolling(w20: readonly RollingPoint[], w50: readonly RollingPoint[], unit: StatsUnit): RollingDrawing | null {
  const first = w20[0]
  const last = w20.at(-1)
  const values = [...w20, ...w50].flatMap((point) => {
    const value = rollingValue(point, unit)
    return value === null ? [] : [value]
  })
  if (first === undefined || last === undefined || values.length === 0) return null
  const top = Math.max(0, ...values)
  const bottom = Math.min(0, ...values)
  const span = Math.max(1, top - bottom)
  const y = (value: number): number => SIZE.top + Math.round(((top - value) * plotHeight) / span)
  const x = (k: number): number => SIZE.left + (last.k === first.k ? Math.round(plotWidth / 2) : Math.round(((k - first.k) * plotWidth) / (last.k - first.k)))
  const runs = (points: readonly RollingPoint[]): string[] => {
    const found: Mark[][] = [[]]
    for (const point of points) {
      const value = rollingValue(point, unit)
      if (value === null) found.push([])
      else found.at(-1)?.push({ x: x(point.k), y: y(value) })
    }
    return found.filter((run) => run.length > 0).map((run) => run.map((mark) => `${String(mark.x)},${String(mark.y)}`).join(' '))
  }
  const ticks = [...new Set([top, 0, bottom])]
  return {
    w20: runs(w20),
    w50: runs(w50),
    zeroY: y(0),
    yTicks: ticks.map((value) => ({ y: y(value), value })),
    xTicks: (first.k === last.k ? [first] : [first, last]).map((point) => ({ x: x(point.k), day: point.day, k: point.k })),
  }
}
