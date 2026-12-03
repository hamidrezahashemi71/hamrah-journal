import type { IndicatorItem } from '../../../../shared/chart-indicator/status.ts'
import type { IndicatorOverrides } from '../../../../shared/schemas/chart-indicator.ts'
import { FRESH_MS, type ChartStatusRead } from '../levels/drawn.ts'

/**
 * **«اندیکاتور» — what the tab shows, from the indicator's own status** (CHART-1, the plan's §2.2; D-1134) — pure. The
 * switches are the indicator's declaration, never the journal's list: one control per item the freshest running chart
 * declares, in its order, so no switch's name is a literal here (C14) and a later indicator's new switch appears with no
 * change (its English label until a locale entry exists). A value is his override when he set one, else the chart's.
 */

/** A chart's one line: running and fresh, silent for a while, or removed. */
export type ChartLine =
  | { readonly state: 'running'; readonly symbol: string; readonly timeframe: string; readonly version: string; readonly ageMs: number }
  | { readonly state: 'silent'; readonly symbol: string; readonly timeframe: string; readonly ageMs: number }
  | { readonly state: 'stopped'; readonly symbol: string; readonly timeframe: string; readonly ageMs: number }

export function chartLinesOf(charts: readonly ChartStatusRead[]): ChartLine[] {
  return [...charts]
    .sort((a, b) => a.symbol.localeCompare(b.symbol) || a.timeframe.localeCompare(b.timeframe))
    .map((chart) => {
      const { symbol, timeframe } = chart
      if (chart.state === 'stopped') return { state: 'stopped', symbol, timeframe, ageMs: chart.age_ms }
      if (chart.age_ms > FRESH_MS) return { state: 'silent', symbol, timeframe, ageMs: chart.age_ms }
      return { state: 'running', symbol, timeframe, version: chart.version, ageMs: chart.age_ms }
    })
}

/** One control, as drawn: the item, the value in force, and whether it is his (the file's) or the indicator's input. */
export interface ItemShown {
  readonly item: IndicatorItem
  readonly value: string
  readonly source: 'file' | 'input'
}

/** The freshest running chart's declared items, each with his override over the chart's value; none with no chart. */
export function itemsShownOf(charts: readonly ChartStatusRead[], overrides: IndicatorOverrides): ItemShown[] {
  const freshest = [...charts].filter((chart) => chart.state === 'running' && chart.age_ms <= FRESH_MS).sort((a, b) => a.age_ms - b.age_ms)[0]
  if (freshest === undefined) return []
  return freshest.items.map((item) => {
    const own = overrides[item.key]
    return own === undefined ? { item, value: item.value, source: item.source === 'file' ? 'file' : 'input' } : { item, value: own, source: 'file' }
  })
}

/** The whole set after one change — the store keeps what it is given (PUT's one writer). */
export function overridesWith(overrides: IndicatorOverrides, key: string, value: string): IndicatorOverrides {
  return { ...overrides, [key]: value }
}

/** Hundredths as the box shows them («1.50»), and back; text never through a float. */
export function hundredthsText(value: string): string {
  if (!/^\d+$/.test(value)) return value
  const padded = value.padStart(3, '0')
  return `${String(Number(padded.slice(0, -2)))}.${padded.slice(-2)}`
}

/**
 * **The distance he typed, as the indicator will take it** — hundredths within the item's own least and most and ON its
 * step, or null: 1.03 refuses a value off its step (`ChartValueOk`) and keeps its input's, so the tab must never store
 * one and show it in force (the review of commit 10).
 */
export function hundredthsFor(text: string, item: { readonly min: number | null; readonly max: number | null; readonly step: number | null }): string | null {
  const hundredths = hundredthsOf(text)
  if (hundredths === null) return null
  const value = Number(hundredths)
  const least = item.min ?? 0
  if (value < least || (item.max !== null && value > item.max)) return null
  return item.step !== null && item.step > 0 && (value - least) % item.step !== 0 ? null : hundredths
}

export function hundredthsOf(text: string): string | null {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim())
  if (match === null) return null
  return String(Number(match[1]) * 100 + Number((match[2] ?? '0').padEnd(2, '0')))
}
