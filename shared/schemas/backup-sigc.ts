import { z } from 'zod'

import { DayWatchRowSchema, type DayWatchRow } from './day-watch.ts'
import {
  EdgeHealthSchema, SignalReconciliationSchema, SignalShadowOutcomeSchema, type EdgeHealth, type SignalReconciliation, type SignalShadowOutcome,
} from './edge-health.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **SIG-C's weekly runs and reconciliations, in a backup** (0056, D-886 … D-889) — spread into `BackupShapeSchema`.
 * Optional, as every list since 0015: a file from before 0056 holds neither. A week's run reads 60 days of MetaTrader's
 * history that it will not hold for ever, so a restore must not lose it.
 */
export const SIGC_BACKUP_SHAPE = {
  edge_health: z.array(EdgeHealthSchema).optional(),
  signal_reconciliations: z.array(SignalReconciliationSchema).optional(),
  /** 0063, SIG-C-SHADOW (D-951): every shadow signal's own walk — a file from before 0063 holds none. */
  signal_shadow_outcomes: z.array(SignalShadowOutcomeSchema).optional(),
  /** 0064, WATCH-1 (D-955): whether the journal was watching each day — the days SIG-C's criterion counts. None before 0064. */
  day_watch: z.array(DayWatchRowSchema).optional(),
}

interface Held {
  readonly edge_health?: readonly EdgeHealth[] | undefined
  readonly signal_reconciliations?: readonly SignalReconciliation[] | undefined
  readonly signal_shadow_outcomes?: readonly SignalShadowOutcome[] | undefined
  readonly day_watch?: readonly DayWatchRow[] | undefined
  readonly signals?: readonly { readonly id: string; readonly account_id: string }[] | undefined
}

/**
 * **0056's two lists, judged before a restore touches anything**: each run once, one a week per (account, symbol, last
 * day) — the table's UNIQUE — of an account the file holds; each reconciliation once per signal and once per trade, its
 * signal and its trade both in the file, of its own account; each shadow outcome (0063) once per signal, its signal in the
 * file, of its own account; each day's watch (0064) once per (account, broker day), of an account the file holds.
 */
export function sigcIssues(backup: Held, accountIds: ReadonlySet<string>, cardAccounts: ReadonlyMap<string, string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  const weeks = new Set<string>()
  ;(backup.edge_health ?? []).forEach((edge, index) => {
    if (ids.has(edge.id)) issues.push({ path: ['edge_health', index, 'id'], message: `edge health ${edge.id} is in this backup twice — this backup is damaged` })
    ids.add(edge.id)
    const week = `${edge.account_id}/${edge.symbol}/${edge.period_to}`
    if (weeks.has(week)) issues.push({ path: ['edge_health', index, 'period_to'], message: `the ${edge.symbol} week ending ${edge.period_to} is in this backup twice — this backup is damaged` })
    weeks.add(week)
    if (!accountIds.has(edge.account_id)) issues.push({ path: ['edge_health', index, 'account_id'], message: `the edge health ending ${edge.period_to} belongs to an account that is not in this backup` })
  })
  const signalAccounts = new Map((backup.signals ?? []).map((signal) => [signal.id, signal.account_id]))
  const signals = new Set<string>()
  const trades = new Set<string>()
  ;(backup.signal_reconciliations ?? []).forEach((row, index) => {
    if (signals.has(row.signal_id)) issues.push({ path: ['signal_reconciliations', index, 'signal_id'], message: 'a signal is reconciled twice in this backup — this backup is damaged' })
    signals.add(row.signal_id)
    if (trades.has(row.trade_card_id)) issues.push({ path: ['signal_reconciliations', index, 'trade_card_id'], message: 'a trade is reconciled twice in this backup — this backup is damaged' })
    trades.add(row.trade_card_id)
    if (signalAccounts.get(row.signal_id) !== row.account_id) issues.push({ path: ['signal_reconciliations', index, 'signal_id'], message: 'a reconciliation names a signal this backup does not hold on its account' })
    if (cardAccounts.get(row.trade_card_id) !== row.account_id) issues.push({ path: ['signal_reconciliations', index, 'trade_card_id'], message: 'a reconciliation names a trade this backup does not hold on its account' })
  })
  const outcomes = new Set<string>()
  ;(backup.signal_shadow_outcomes ?? []).forEach((row, index) => {
    if (outcomes.has(row.signal_id)) issues.push({ path: ['signal_shadow_outcomes', index, 'signal_id'], message: 'a signal has two shadow outcomes in this backup — this backup is damaged' })
    outcomes.add(row.signal_id)
    if (signalAccounts.get(row.signal_id) !== row.account_id) issues.push({ path: ['signal_shadow_outcomes', index, 'signal_id'], message: 'a shadow outcome names a signal this backup does not hold on its account' })
  })
  const watchedDays = new Set<string>()
  ;(backup.day_watch ?? []).forEach((row, index) => {
    const key = `${row.account_id}/${row.broker_day}`
    if (watchedDays.has(key)) issues.push({ path: ['day_watch', index, 'broker_day'], message: `the watch of ${row.broker_day} is in this backup twice — this backup is damaged` })
    watchedDays.add(key)
    if (!accountIds.has(row.account_id)) issues.push({ path: ['day_watch', index, 'account_id'], message: `the watch of ${row.broker_day} belongs to an account that is not in this backup` })
  })
  return issues
}
