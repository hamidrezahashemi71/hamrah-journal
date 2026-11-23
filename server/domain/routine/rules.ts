import { brokerMidnight, utcOfBrokerUnix } from '../../../shared/broker-day.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { DayRoutineRow, RoutineRefusal } from '../../../shared/schemas/day-routine.ts'
import { SP2L_RULES } from '../../../shared/sp2l/params.ts'

/**
 * **«آیین پیش‌بازار» — the rules its writes are judged by, pure** (SMB7-C, S2, S5). The transaction that applies them
 * is `server/routine/write.ts`'s; the clock is the caller's. Never a gate: none of these decides anything outside the
 * routine's own row — no save, no send, no card waits on it.
 *
 * - **Which day takes it**: the current broker day only, by the rule his context call and his mood share
 *   (`headerCallVerdict`, D-559) — so the three can never disagree about "today". The simulator's accounts are never
 *   offered it: a replayed day is not a morning he prepares for.
 * - **The No-Trade line is written once** (S3): a day already holding its note answers ALREADY and writes nothing —
 *   a second press, a retry, a reload. A note destroyed from the bin lets go of the link (`ON DELETE SET NULL`), and
 *   only then may another be written.
 * - **The finish is written once, and only after the No-Trade line** (S3: the line is the flow's one mandatory step):
 *   a finished day answers ALREADY and keeps its row as it was (the idempotent re-run); a day with no line is refused.
 */
export type HeaderVerdict = 'OK' | 'NOT_TODAY' | 'NO_CLOCK'

export function routineRefusal(account: Pick<Account, 'account_type'>, verdict: HeaderVerdict): RoutineRefusal | null {
  if (account.account_type === 'SIM') return 'SIM'
  return verdict === 'OK' ? null : verdict
}

/**
 * **When the routine's morning ends** (UX-11 item 20, D-1081): «تا 10:30 بروکر» — the detector's first signal candle
 * (`SP2L_RULES.windowFromMinute`, the one number the offer's words print) on the broker day `day`, as the instant it is
 * by the account's measured offset. Null with no offset — an account bound to no login, or a clock never measured: the
 * journal cannot say whether it has passed. The offer reads it to go quiet; nothing else does (never a gate).
 */
export function routineDeadline(day: string, offsetMinutes: number | undefined): string | null {
  return offsetMinutes === undefined ? null : utcOfBrokerUnix(brokerMidnight(day) + SP2L_RULES.windowFromMinute * 60, offsetMinutes)
}

export type NoTradeDecision = 'WRITE' | 'ALREADY'

export const noTradeDecision = (row: DayRoutineRow | null): NoTradeDecision => (row?.no_trade_card_id == null ? 'WRITE' : 'ALREADY')

export type FinishDecision = 'FINISH' | 'ALREADY' | 'NO_TRADE_LINE'

export function finishDecision(row: DayRoutineRow | null): FinishDecision {
  if (row?.finished_at != null) return 'ALREADY'
  return row?.no_trade_card_id == null ? 'NO_TRADE_LINE' : 'FINISH'
}

/** The refusal's words on the wire — the client says its own, in his language. */
export const NO_TRADE_LINE_MISSING = 'the No-Trade line is written before the routine is finished'
