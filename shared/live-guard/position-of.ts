import type { GuardStatus } from './status.ts'

/**
 * **Whether an account has a position open, by the guard's own last read** — moved out of `server/ai/service.ts`
 * verbatim (MENTOR-1B, scope-warden's cut 6) when the tips came to ask the same question; «گفت‌وگو»'s answers are
 * unchanged (`position-of.test.ts`).
 *
 * Flat only when the guard is watching THIS account and counts no open position — unknown is never flat (WAIT-1).
 */
export type GuardPosition = 'FLAT' | 'OPEN' | 'UNKNOWN'

export function positionOf(status: GuardStatus, accountId: string): GuardPosition {
  if (status.state !== 'watching' || status.account_id !== accountId || status.open_positions === undefined) return 'UNKNOWN'
  return status.open_positions === 0 ? 'FLAT' : 'OPEN'
}
