import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { CeilingFact, DayFacts, PropFact } from '../../../shared/schemas/day-review.ts'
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

/**
 * **The prop firm's own ceilings of the day, as the guard logged them** (PROP-2, D-676): R15's row first — the day's
 * first line — else the first R30 / R31 row that carried one; the peaks are the most an R30 / R31 state row measured,
 * and the breach is the first of them to reach it. R30's frozen-basis row is not a state, and carries no drawdown.
 */
export function ceilingFacts(input: Pick<DayReviewInput, 'alerts'>): CeilingFact {
  const states = (rule: string) => input.alerts.filter((alert) => alert.rule === rule && alert.subject === '')
  const r15 = input.alerts.filter((alert) => alert.rule === 'R15')
  const [r30, r31] = [states('R30'), states('R31')]
  const textIn = <T extends string>(alerts: readonly AlertEvent[], key: string, allowed: readonly T[]): T | null =>
    alerts.map((alert) => alert.measured[key]).find((one): one is T => typeof one === 'string' && (allowed as readonly string[]).includes(one)) ?? null
  const breach = [...r30, ...r31].filter((alert) => alert.measured.state === 'breach').sort((a, b) => a.broker_time.localeCompare(b.broker_time))[0]
  return {
    daily_dd_max_bp: firstMeasured(r15, 'prop_daily_dd_max_bp') ?? firstMeasured(r30, 'limit_bp'),
    daily_basis: textIn(r15, 'prop_daily_dd_basis', ['equity_sod', 'balance_sod']) ?? textIn(r30, 'basis', ['equity_sod', 'balance_sod']),
    daily_peak_minor: largestMeasured(r30, 'used_minor'),
    total_dd_max_bp: firstMeasured(r15, 'prop_total_dd_max_bp') ?? firstMeasured(r31, 'limit_bp'),
    total_mode: textIn(r15, 'prop_total_dd_mode', ['static', 'trailing']) ?? textIn(r31, 'mode', ['static', 'trailing']),
    total_peak_minor: largestMeasured(r31, 'used_minor'),
    breach: breach === undefined ? null : breach.rule === 'R30' ? 'R30' : 'R31',
  }
}

/**
 * **The prop firm's limits of the day, as the guard logged them** (PROP-1, D-648): frozen from the day's rows, never
 * read from the settings as they are now. The limits from R15's row — the day's first line — else from the first R27 /
 * R28 row that carried one; the peaks are the most an R27 / R28 row measured. Null where nothing was logged.
 */
export function propFacts(input: Pick<DayReviewInput, 'alerts'>): PropFact {
  const of = (rule: string) => input.alerts.filter((alert) => alert.rule === rule)
  const [r15, r27, r28] = [of('R15'), of('R27'), of('R28')]
  const basisIn = (alerts: readonly AlertEvent[], key: string): 'balance_sod' | 'equity_now' | null => {
    const value = alerts.map((alert) => alert.measured[key]).find((one) => one === 'balance_sod' || one === 'equity_now')
    return value === 'balance_sod' || value === 'equity_now' ? value : null
  }
  return {
    open_risk_max_bp: firstMeasured(r15, 'prop_open_risk_max_bp') ?? firstMeasured(r27, 'limit_bp'),
    floating_loss_max_bp: firstMeasured(r15, 'prop_floating_loss_max_bp') ?? firstMeasured(r28, 'limit_bp'),
    basis: basisIn(r15, 'prop_basis') ?? basisIn([...r27, ...r28], 'basis'),
    open_risk_peak_minor: largestMeasured(r27, 'open_risk_minor'),
    floating_loss_peak_minor: largestMeasured(r28, 'floating_loss_minor'),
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
