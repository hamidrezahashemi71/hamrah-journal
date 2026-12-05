import type { MoneyR } from '../../../../shared/schemas/stats-figures.ts'
import type { DailyPoint } from '../../../../shared/schemas/stats-layout.ts'
import type { StatsUnit } from '../unit.ts'
import { distinctTicks, SIZE, type Mark, type YTick } from './geometry.ts'

/**
 * **The daily P&L's drawing, in whole pixels** (STATS-1C B2, D-987) — projection only (UI_DESIGN_SYSTEM §6). One y-axis in
 * the unit chosen, zero always in view: each day's bar grows from zero (its sign by its side of the line, never by a
 * colour — D-900), the running total a line over the same axis; days left to right in both languages, one slot each.
 * A day nothing closed draws no bar; a total with no R breaks the R line rather than being drawn at 0.
 */
export interface Bar {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly day: string
}

export interface DailyDrawing {
  readonly bars: readonly Bar[]
  readonly cumulative: readonly string[]
  readonly zeroY: number
  readonly yTicks: readonly YTick[]
  readonly xTicks: readonly { readonly x: number; readonly day: string }[]
  /** Each day, left to right: its x and the running total's y there, null where none is drawn (UX-13 item 5). */
  readonly columns: readonly { readonly x: number; readonly cumulative: number | null }[]
}

const plotWidth = SIZE.width - SIZE.left - SIZE.right
const plotHeight = SIZE.height - SIZE.top - SIZE.bottom
const BAR_MAX = 24 // px: a bar is thin, never the slot (dataviz marks)

const valueOf = (figure: MoneyR | null, unit: StatsUnit): number | null => (figure === null ? null : unit === 'money' ? figure.net_minor : figure.r_hundredths)

/** Null when no day closed a trade — or, in R, none closed one with an R: an empty plot says nothing. */
export function drawDaily(points: readonly DailyPoint[], unit: StatsUnit): DailyDrawing | null {
  const n = points.length
  const values = points.flatMap((point) => [valueOf(point.total, unit), valueOf(point.cumulative, unit)]).filter((value) => value !== null)
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined || values.length === 0) return null
  if (!points.some((point) => valueOf(point.total, unit) !== null)) return null
  const top = Math.max(0, ...values)
  const bottom = Math.min(0, ...values)
  const span = Math.max(1, top - bottom)
  const y = (value: number): number => SIZE.top + Math.round(((top - value) * plotHeight) / span)
  const x = (index: number): number => SIZE.left + Math.round(((2 * index + 1) * plotWidth) / (2 * n))
  const width = Math.min(BAR_MAX, Math.max(2, Math.round((plotWidth * 6) / (10 * n))))
  const zeroY = y(0)
  const bars = points.flatMap((point, index) => {
    const value = valueOf(point.total, unit)
    if (value === null) return []
    const at = y(value)
    return [{ x: x(index) - Math.round(width / 2), y: Math.min(at, zeroY), width, height: Math.max(1, Math.abs(at - zeroY)), day: point.day }]
  })
  const runs: Mark[][] = [[]]
  points.forEach((point, index) => {
    const value = valueOf(point.cumulative, unit)
    if (value === null) runs.push([])
    else runs.at(-1)?.push({ x: x(index), y: y(value) })
  })
  return {
    columns: points.map((point, index) => {
      const value = valueOf(point.cumulative, unit)
      return { x: x(index), cumulative: value === null ? null : y(value) }
    }),
    bars,
    cumulative: runs.filter((run) => run.length > 0).map((run) => run.map((mark) => `${String(mark.x)},${String(mark.y)}`).join(' ')),
    zeroY,
    yTicks: distinctTicks([0, top, bottom], y),
    xTicks: (n === 1 ? [0] : [0, n - 1]).map((index) => ({ x: x(index), day: points[index]?.day ?? '' })),
  }
}
