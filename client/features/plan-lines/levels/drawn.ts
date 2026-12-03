import type { IndicatorStatus } from '../../../../shared/chart-indicator/status.ts'

/** A chart's status as the journal answers it: what the indicator said, and how long ago (`GET …/indicator`). */
export type ChartStatusRead = IndicatorStatus & { readonly age_ms: number }

/** A status older than this is a chart that stopped answering (the plan's §2.2: 15 s, three missed writes). */
export const FRESH_MS = 15_000

/**
 * **What the chart says it drew of his levels** (CHART-1, the plan's §2.3 and §7 row 11; D-1133) — pure. The freshest
 * running chart of this symbol that reports its levels file: «کشیده‌شده n از t · age پیش», `t` the levels the file
 * carries now. None fresh: «HamrahPrep … دیده نمی‌شود (آخرین بار {t})» — the levels are kept and drawn when it runs;
 * `lastMs` is the newest report's age of any chart of the account, null when none ever wrote (1.02 writes none).
 */
export type DrawnLine =
  | { readonly state: 'drawn'; readonly drawn: number; readonly total: number; readonly ageMs: number }
  | { readonly state: 'notRunning'; readonly lastMs: number | null }

export function drawnLineOf(charts: readonly ChartStatusRead[], symbol: string, total: number): DrawnLine {
  const fresh = charts
    .filter((chart) => chart.state === 'running' && chart.age_ms <= FRESH_MS && chart.symbol === symbol)
    .flatMap((chart) => chart.drawn.filter((report) => report.file === 'levels').map((report) => ({ report, ageMs: chart.age_ms })))
    .sort((a, b) => a.ageMs - b.ageMs)
  const newest = fresh[0]
  if (newest !== undefined) return { state: 'drawn', drawn: newest.report.rows, total, ageMs: newest.ageMs }
  const ages = charts.map((chart) => chart.age_ms)
  return { state: 'notRunning', lastMs: ages.length === 0 ? null : Math.min(...ages) }
}

/** When a chart last said anything, as a clock time of his («آخرین بار 13:05») — «—» when none ever did (1.02 says nothing). */
export function lastSeenText(lastMs: number | null, nowMs: number): string {
  if (lastMs === null) return '—'
  const at = new Date(nowMs - lastMs)
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
}
