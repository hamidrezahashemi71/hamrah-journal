import { DAILY_LIMIT_REACHED } from '../../../../shared/live-guard/r1-daily-loss.ts'
import type { DayGate, GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../../shared/schemas/alert-event.ts'
import type { DayRulesToday } from '../../../../shared/schemas/day-mood.ts'

/**
 * **Whether the day is stopped, as the box says it — E-6's own reading, lent to the guard's status** (GUARD-READ-1 G2,
 * D-1148; the plan's §3.7, "the one source of stopped", in place of §1.6's interim reading, D-1140). Display only: it decides
 * nothing, and the executor's own gate (E-6) still judges every send.
 *
 * - The guard watching this account: `status.day_gate` (D-1147) — R1, R6, R29, R9 or DAY_END, in E-6's order — and, while it
 *   says none, his «پایان روز» (`DayRulesToday.day_end`): the seconds between his press and the guard's next tick.
 * - Not watching it (off, MetaTrader not answering, its clock, another account), or a status without the field (a lend that
 *   threw): his «پایان روز» alone — what E-6 itself reads without a fresh judging. The mood gate and the count of trades are
 *   no longer read here: a day not judged now is not said to be stopped by them (E-6 does not stop it either).
 */
export function dayStopOf({ rules, status, accountId }: {
  rules: DayRulesToday | null
  status: GuardStatus | null
  accountId: string
}): DayGate | null {
  const lent = status?.state === 'watching' && status.account_id === accountId ? status.day_gate ?? null : null
  return lent ?? (rules !== null && rules.day_end !== null ? DAY_END : null)
}

const DAY_END: DayGate = { rule: 'DAY_END' }

/**
 * A stop that stops the day — R9's does not: E-6 removes the orders whose risk is more than the budget left, and a smaller
 * one may still be sent (the send gates judge it). Only a stopped day puts the risk left and the rail at the edge (§1.6).
 */
export const stopsTheDay = (stop: DayGate | null): boolean => stop !== null && stop.rule !== 'R9'

/**
 * **R1's fact: the daily loss limit was reached today — DISPLAY ONLY, a fact and not a stop** (§1.6; A1, A2). R1 writes a
 * row at 50 %, 75 % and 100 % of the limit, the strip's alerts are filed by the LOCAL day (an R1 of the New York close sits
 * on the next tab), and E-6 judges R1 live (a floating loss that recovers turns its gate green while the row stays) — so
 * only a 100 % row (`DAILY_LIMIT_REACHED`) of the status' own broker day, on the watched account, says it. Decides nothing.
 * While E-6's own R1 stops the day, the stop says it and this is not said twice (`guardNow.ts`).
 */
export function limitReachedToday({ alerts, status, accountId }: {
  alerts: readonly AlertEvent[]
  status: GuardStatus | null
  accountId: string
}): boolean {
  if (status?.state !== 'watching' || status.account_id !== accountId) return false
  return alerts.some((alert) =>
    alert.rule === 'R1' && alert.step === DAILY_LIMIT_REACHED && alert.broker_day === status.broker_day && alert.account_id === accountId)
}
