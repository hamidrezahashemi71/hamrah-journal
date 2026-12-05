import type { EquityPoint } from '../../../../shared/schemas/stats.ts'

/**
 * **The equity chart's drawing, in whole pixels** (STATS-1A, D-900) — projection only: every value is the report's
 * (UI_DESIGN_SYSTEM §6: charts compute nothing). One y-axis, in the account's money; days left to right in both
 * languages. Integer arithmetic: a coordinate is `Math.round` of integers, so no money ever passes through a float.
 */
export const SIZE = { width: 560, height: 200, left: 72, right: 8, top: 8, bottom: 22 } as const

/** A y label's line: two labels closer than this would be drawn over each other (`.tick` is `--text-xs`, 11 px). */
export const TICK_GAP_PX = 12

export interface YTick {
  readonly y: number
  readonly value: number
}

/**
 * **Each y label once, never two on one line** (PLAYS-1C item 00, D-1000) — the one tick rule of the three charts. The
 * values come in priority order (the chart's own reference first); one already labelled, or one whose line falls within
 * `TICK_GAP_PX` of a line already labelled, is left out. Top to bottom. A chart keys its ticks by value, so a key is
 * never shared.
 */
export function distinctTicks(values: readonly number[], y: (value: number) => number): YTick[] {
  const kept: YTick[] = []
  for (const value of values) {
    const at = y(value)
    if (!kept.some((tick) => tick.value === value || Math.abs(tick.y - at) < TICK_GAP_PX)) kept.push({ y: at, value })
  }
  return kept.sort((a, b) => a.y - b.y)
}

export interface Mark {
  readonly x: number
  readonly y: number
}

export interface Drawing {
  readonly balance: string
  /** Each run of days whose lowest equity is known, as one polyline; a day not known breaks it. */
  readonly equity: readonly string[]
  /** Its points that are the worst case of overlapping positions — drawn hollow. */
  readonly bounds: readonly Mark[]
  readonly peak: string
  readonly r31: readonly string[]
  /** R30's floor is each day's own level: one short level per day, never a line between two days. */
  readonly r30: readonly string[]
  readonly yTicks: readonly { readonly y: number; readonly minor: number }[]
  readonly xTicks: readonly { readonly x: number; readonly day: string }[]
  /** Each day, left to right: its x and the y of each line drawn there, null where it draws none (UX-13 item 5). */
  readonly columns: readonly EquityColumn[]
}

export interface EquityColumn {
  readonly x: number
  readonly balance: number
  readonly equity: number | null
  readonly peak: number
  readonly r31: number | null
  readonly r30: number | null
}

const plotWidth = SIZE.width - SIZE.left - SIZE.right
const plotHeight = SIZE.height - SIZE.top - SIZE.bottom

export function drawEquity(points: readonly EquityPoint[]): Drawing | null {
  if (points.length === 0) return null
  const values = points.flatMap((point) => [point.balance_minor, point.peak_minor, point.equity_low_minor, point.r31_floor_minor, point.r30_floor_minor].filter((value) => value !== null))
  const top = Math.max(...values)
  const bottom = Math.min(...values)
  // A flat range (no closed trade moved it) is one level: drawn across the plot's middle, labelled once.
  const middle = SIZE.top + Math.round(plotHeight / 2)
  const y = top === bottom ? (): number => middle : (valueMinor: number): number => SIZE.top + Math.round(((top - valueMinor) * plotHeight) / (top - bottom))
  const x = (index: number): number => SIZE.left + (points.length === 1 ? Math.round(plotWidth / 2) : Math.round((index * plotWidth) / (points.length - 1)))
  const half = points.length === 1 ? 12 : Math.max(2, Math.round(plotWidth / (2 * (points.length - 1))))
  const line = (marks: readonly Mark[]): string => marks.map((mark) => `${String(mark.x)},${String(mark.y)}`).join(' ')

  const runs = (pick: (point: EquityPoint) => number | null): string[] => {
    const found: Mark[][] = [[]]
    points.forEach((point, index) => {
      const value = pick(point)
      if (value === null) found.push([])
      else found.at(-1)?.push({ x: x(index), y: y(value) })
    })
    return found.filter((run) => run.length > 0).map(line)
  }

  const yOf = (value: number | null): number | null => (value === null ? null : y(value))
  return {
    columns: points.map((point, index) => ({
      x: x(index), balance: y(point.balance_minor), equity: yOf(point.equity_low_minor), peak: y(point.peak_minor),
      r31: yOf(point.r31_floor_minor), r30: yOf(point.r30_floor_minor),
    })),
    balance: line(points.map((point, index) => ({ x: x(index), y: y(point.balance_minor) }))),
    equity: runs((point) => point.equity_low_minor),
    bounds: points.flatMap((point, index) => (point.bound && point.equity_low_minor !== null ? [{ x: x(index), y: y(point.equity_low_minor) }] : [])),
    peak: line(points.map((point, index) => ({ x: x(index), y: y(point.peak_minor) }))),
    r31: runs((point) => point.r31_floor_minor),
    r30: points.flatMap((point, index) => (point.r30_floor_minor === null ? [] : [`M${String(x(index) - half)} ${String(y(point.r30_floor_minor))} H${String(x(index) + half)}`])),
    yTicks: distinctTicks([top, bottom, bottom + Math.round((top - bottom) / 2)], y).map((tick) => ({ y: tick.y, minor: tick.value })),
    xTicks: (points.length === 1 ? [0] : [0, points.length - 1]).map((index) => ({ x: x(index), day: points[index]?.day ?? '' })),
  }
}
