import type { GuardStatus } from '../../shared/live-guard/status.ts'

/**
 * The status the day view reads, with when the shadow pass and the condition engine last kept something (SIG-A, S4): it
 * re-reads when either moves. Moved out of `mount.ts` whole when that file reached the ~250-line rule (SCAN-1, D-1191).
 */
export function withPassStamps(status: GuardStatus, signalsAt: string | null, conditionsAt: string | null, breakoutsAt: string | null): GuardStatus {
  return status.state === 'watching' ? { ...status, signals_at: signalsAt, conditions_at: conditionsAt, breakouts_at: breakoutsAt } : status
}

/** The later of two instants, either may be missing — BRK-1's fill, BRK-2's stamp and the player's writes share `breakouts_at`. */
export function laterOf(one: string | null, other: string | null): string | null {
  if (one === null || other === null) return one ?? other
  return Date.parse(one) >= Date.parse(other) ? one : other
}
