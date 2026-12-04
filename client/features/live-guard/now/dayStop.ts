import { DAILY_LIMIT_REACHED } from '../../../../shared/live-guard/r1-daily-loss.ts'
import type { GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../../shared/schemas/alert-event.ts'
import type { DayRulesToday } from '../../../../shared/schemas/day-mood.ts'

/**
 * **Whether the day is stopped, as the box says it — DISPLAY ONLY, no judging of its own** (GUARD-BOX-1 §1.6, D-1140;
 * scope-warden's condition, data-integrity-reviewer A1/A2). It reads only what the server itself decided, and decides
 * nothing: the executor's own gate (E-6) judges every send, and nothing here is read by it, sends, cancels or moves.
 *
 * - `DAY_END` — his «پایان روز» on this broker day (`DayRulesToday.day_end`, GREEN-3 D).
 * - `R29` — the mood gate holds (`DayRulesToday.gate`); a silenced gate still stops (D-981: silence hides the voice only).
 * - `R6` — the day's trades at his most, the server's own count (`status.trades`, `tick.ts`), the watched account only.
 *
 * In that order: his own press first, then the gate, then the count. R1 is NOT a stop here (`limitReachedToday`). The one
 * source of "stopped" is GUARD-READ-1's (E-6's own verdict lent to the status); until it ships, these three.
 */
export type DayStop = 'DAY_END' | 'R29' | 'R6'

export function dayStopOf({ rules, status, accountId }: {
  rules: DayRulesToday | null
  status: GuardStatus | null
  accountId: string
}): DayStop | null {
  if (rules !== null && rules.day_end !== null) return 'DAY_END'
  if (rules !== null && rules.gate !== null) return 'R29'
  if (status?.state === 'watching' && status.account_id === accountId && status.trades !== null && status.trades.n >= status.trades.max) return 'R6'
  return null
}

/**
 * **R1's fact: the daily loss limit was reached today — DISPLAY ONLY, a fact and not a stop** (§1.6; A1, A2). R1 writes a
 * row at 50 %, 75 % and 100 % of the limit, the strip's alerts are filed by the LOCAL day (an R1 of the New York close sits
 * on the next tab), and E-6 judges R1 live (a floating loss that recovers turns its gate green while the row stays) — so
 * only a 100 % row (`DAILY_LIMIT_REACHED`) of the status' own broker day, on the watched account, says it. Decides nothing.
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
