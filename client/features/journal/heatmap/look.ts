import type { HeatDay } from '../../../../shared/schemas/day-heat.ts'

/**
 * **What a cell wears, pure** (HEATMAP-1, D-1233; his ruling of 2026-12-25: a day's colour is its result as a percent of
 * that day's start balance). The side is the result's own sign in money, so a loss under 0.005 % is still a loss; the
 * strength is the percent's step.
 *
 * - `none` — no trade and no result: the faintest cell.
 * - `flat` — the day ended where it began.
 * - `unmeasured` — a result, and no start balance to measure it by: no colour, and the tooltip says why.
 */
export type HeatStep = 1 | 2 | 3 | 4 | 5
export type HeatLook = 'none' | 'flat' | 'unmeasured' | `profit-${HeatStep}` | `loss-${HeatStep}`

/** Where steps 2, 3, 4 and 5 begin, in basis points: 0.25 %, 0.5 %, 1 %, 1.5 % — his ruling, 2026-12-25 (UI_DESIGN_SYSTEM §4 «نقشهٔ عملکرد»). */
export const STEP_EDGES_BP = [25, 50, 100, 150] as const
export const HEAT_STEPS: readonly HeatStep[] = [1, 2, 3, 4, 5]

export function stepOf(bp: number): HeatStep {
  const size = Math.abs(bp)
  return HEAT_STEPS[STEP_EDGES_BP.filter((edge) => size >= edge).length] ?? 1
}

export function lookOf(day: HeatDay | undefined): HeatLook {
  if (day === undefined || (day.trades_n === 0 && day.pnl_minor === 0)) return 'none'
  if (day.pnl_bp === null) return 'unmeasured'
  if (day.pnl_minor === 0) return 'flat'
  return `${day.pnl_minor > 0 ? 'profit' : 'loss'}-${stepOf(day.pnl_bp)}`
}
