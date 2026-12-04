import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { STALE_AFTER_MS, type ReadState } from './freshness.ts'

/**
 * **«خواندن دوباره»: his press, and what it says — pure** (GUARD-READ-1 G2, D-1148; the plan's §3.7, Q1 = A). The press asks
 * the guard for a whole read of MetaTrader at its next tick (`POST …/read-now`, which reads nothing itself and answers the
 * count to wait for, D-1147). **"Read" is a count, never a time** (B1): the press is read once a status received AFTER its
 * answer says `deals_asked ≥` that count, for this account — a status in hand when the answer came never says so (a journal
 * restarted since counts from 0 again: its old status's count belongs to another run). Its time is the read's own
 * (`deals_at`).
 *
 * Until then «در حال خواندن…»; past the page's one bound (`STALE_AFTER_MS`, 20 s, on the ONE timer's monotonic clock —
 * `useFreshness`) «هنوز خوانده نشد», still listening: a read that comes later is still said. A press refused (the guard not
 * watching this account) or not sent: «هنوز خوانده نشد» at once. The page cannot know why a read has not come — a
 * disagreeing read, the minute after a failed one, a slow tick — and does not guess (B5).
 */
export type Press =
  | { readonly state: 'idle' }
  /** Sent, its answer not yet in. */
  | { readonly state: 'sending'; readonly accountId: string; readonly atPerf: number }
  /** Answered: the count to wait for, and the status in hand when the answer came — never the one that says "read". */
  | { readonly state: 'asked'; readonly accountId: string; readonly atPerf: number; readonly asked: number; readonly before: GuardStatus | null }
  /** Refused, or not sent. */
  | { readonly state: 'refused'; readonly accountId: string; readonly atPerf: number }

export const IDLE: Press = { state: 'idle' }

/** What the press says beside it: nothing yet, reading, read at the read's own moment, or not read yet. */
export type PressSays = { readonly says: 'none' } | { readonly says: 'reading' } | { readonly says: 'read'; readonly at: string } | { readonly says: 'notRead' }

/** The press as the page draws it: what it says, and the press itself. */
export interface Again {
  readonly says: PressSays
  readonly press: () => void
}

const NONE: PressSays = { says: 'none' }
const READING: PressSays = { says: 'reading' }
const NOT_READ: PressSays = { says: 'notRead' }

export function pressSays(press: Press, status: GuardStatus | null, accountId: string, nowPerf: number): PressSays {
  if (press.state === 'idle' || press.accountId !== accountId) return NONE
  if (press.state === 'refused') return NOT_READ
  if (press.state === 'asked' && status !== press.before && status?.state === 'watching' && status.account_id === accountId) {
    const { deals_asked: done, deals_at: at } = status
    if (done != null && at != null && done >= press.asked) return { says: 'read', at }
  }
  // A NaN or negative age is no age (freshness.ts): never past the bound — it says no more than «reading».
  const ageMs = nowPerf - press.atPerf
  return Number.isFinite(ageMs) && ageMs > STALE_AFTER_MS ? NOT_READ : READING
}

/** Drawn only while there is a read of this account to read again: silent, quiet or off, the route would refuse — and the line says why. */
export function againFor(read: ReadState, says: PressSays, press: () => void): Again | null {
  return read.shows === 'read' ? { says, press } : null
}
