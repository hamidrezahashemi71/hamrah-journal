import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../broker-day.ts'
import type { EdgeHealth, SignalReconciliation } from '../schemas/edge-health.ts'
import { SIGNAL1_PYRAMID } from './params.ts'

/**
 * **What the day view's header reads** (SIG-C, D-889). Pure.
 *
 * - `health`: the newest week's run, as stored — R and its money beside it (R5) — and whether its sample is small
 *   («نمونه کم» under 8 trend days, the brief).
 * - `week`: the execution gap summed over the taken signals of the run's last week — Monday to Sunday of its
 *   `period_to`, broker days — summed here, on read, never stored; null with none (nothing is said as a zero).
 */
export interface EdgeHealthSummary {
  readonly period_from: string
  readonly period_to: string
  readonly days: number
  readonly trend_days: number
  readonly trades: number
  readonly sum_r_hundredths: number
  readonly net_minor: number
  readonly max_dd_bp: number
  readonly max_dd_minor: number
  readonly few_trend_days: boolean
}

export interface WeekGap {
  readonly from: string
  readonly to: string
  readonly trades: number
  readonly gap_r_hundredths: number
  readonly gap_minor: number
}

export interface EdgeHealthView {
  readonly currency: string
  readonly health: EdgeHealthSummary | null
  readonly week: WeekGap | null
}

const MONDAY = 1

/** Monday to Sunday of the broker week a day falls in. */
export function weekDaysOf(day: string): { readonly from: string; readonly to: string } {
  const midnight = brokerMidnight(day)
  const weekday = new Date(midnight * 1000).getUTCDay()
  const monday = midnight - ((weekday - MONDAY + 7) % 7) * DAY_SECONDS
  return { from: brokerDayOfUnix(monday), to: brokerDayOfUnix(monday + 6 * DAY_SECONDS) }
}

export function edgeHealthViewOf(currency: string, health: EdgeHealth | null, weekRows: readonly SignalReconciliation[]): EdgeHealthView {
  if (health === null) return { currency, health: null, week: null }
  const { from, to } = weekDaysOf(health.period_to)
  const week = weekRows.length === 0 ? null : {
    from, to, trades: weekRows.length,
    gap_r_hundredths: weekRows.reduce((sum, row) => sum + row.gap_r_hundredths, 0),
    gap_minor: weekRows.reduce((sum, row) => sum + row.gap_minor, 0),
  }
  return {
    currency,
    health: {
      period_from: health.period_from, period_to: health.period_to, days: health.days, trend_days: health.trend_days, trades: health.trades,
      sum_r_hundredths: health.sum_r_hundredths, net_minor: health.net_minor, max_dd_bp: health.max_dd_bp, max_dd_minor: health.max_dd_minor,
      few_trend_days: health.trend_days < SIGNAL1_PYRAMID.fewTrendDays,
    },
    week,
  }
}
