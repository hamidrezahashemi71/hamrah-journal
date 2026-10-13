import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { DayFacts } from '../../../shared/schemas/day-review.ts'
import type { DayReviewInput } from './input.ts'

type AlertCount = DayFacts['risk']['alerts'][number]

/**
 * **The day's risk — only what was logged** (owner's ruling, 2026-10-13, D-541).
 *
 * The guard's live figures (the budget, the open risk) exist only while it watches; nothing rebuilds them afterwards
 * from stops that have since moved. So this block reads what the guard wrote down and nothing else: the profit lock's
 * row, the alerts that fired, and the figures those alerts were measured from. **A figure no alert carried is null —
 * "not measured" — and never a zero.** A quiet day inside its budget fires nothing, and then the budget was not logged:
 * that is what the screen says. The guard itself is not changed to log more.
 */
export function riskFacts(input: Pick<DayReviewInput, 'alerts' | 'lock'>): DayFacts['risk'] {
  const { alerts, lock } = input
  return {
    profit_lock: lock === null
      ? null
      : { trigger_day_pnl_minor: lock.trigger_day_pnl_minor, peak_day_pnl_minor: lock.peak_day_pnl_minor, last_day_pnl_minor: lock.last_day_pnl_minor },
    alerts_n: alerts.length,
    alerts: alertCounts(alerts),
    // As first logged that day: the day's start does not move, and the budget is the one it began with.
    balance_at_day_start_minor: firstMeasured(alerts, 'balance_at_day_start_minor'),
    daily_budget_minor: firstMeasured(alerts, 'budget_minor'),
    budget_used_max_minor: largestMeasured(alerts, 'used_minor'),
    open_risk_max_minor: largestMeasured(alerts, 'open_risk_minor'),
  }
}

/** By rule and level, in the order each first fired — the same collapse the day's strip shows, as counts. */
function alertCounts(alerts: readonly AlertEvent[]): AlertCount[] {
  const counts: AlertCount[] = []
  for (const alert of alerts) {
    const index = counts.findIndex((one) => one.rule === alert.rule && one.level === alert.level)
    const seen = counts[index]
    if (seen === undefined) counts.push({ rule: alert.rule, level: alert.level, n: 1, first_broker_time: alert.broker_time, last_broker_time: alert.broker_time })
    else counts[index] = { ...seen, n: seen.n + 1, last_broker_time: alert.broker_time }
  }
  return counts
}

/** Every integer the day's alerts hold under this key. A string, or no such key, is not a figure. */
function measuredUnder(alerts: readonly AlertEvent[], key: string): number[] {
  return alerts.flatMap((alert) => {
    const value = alert.measured[key]
    return typeof value === 'number' ? [value] : []
  })
}

function firstMeasured(alerts: readonly AlertEvent[], key: string): number | null {
  return measuredUnder(alerts, key)[0] ?? null
}

function largestMeasured(alerts: readonly AlertEvent[], key: string): number | null {
  const values = measuredUnder(alerts, key)
  return values.length === 0 ? null : Math.max(...values)
}
