import { useEffect, useRef } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'

/**
 * **A card the guard wrote by itself appears without a reload** (5L-B). The guard's status says when it last wrote a
 * card; the day view reads that status every five seconds already (`useAlerts`), so when the instant moves it re-reads
 * its cards and the reconciliation — the page's own `reloadAfterWrite`, exactly as after a save of his.
 *
 * No second channel and no second timer: one more field on the read that was already repeating.
 */

/** When the guard watching this account last wrote a card; null when it has not, or is not watching this account. */
export function recordedAtOf(guard: GuardStatus, accountId: string): string | null {
  return guard.state === 'watching' && guard.account_id === accountId ? guard.recorded_at : null
}

/**
 * Whether the page should re-read: the instant is there and is not the one last seen. `seen` is `undefined` before the
 * first answer, which never asks for a re-read — the page has only just read everything.
 */
export function hasRecordedSince(seen: string | null | undefined, now: string | null): boolean {
  return seen !== undefined && now !== null && now !== seen
}

/** Calls `onRecorded` each time the guard's last write moves. `guard` is null until the first answer. */
export function useRecorded(guard: GuardStatus | null, accountId: string, onRecorded: (() => void) | undefined): void {
  const seen = useRef<string | null | undefined>(undefined)
  const recordedAt = guard === null ? undefined : recordedAtOf(guard, accountId)
  useEffect(() => {
    if (recordedAt === undefined) return
    const moved = hasRecordedSince(seen.current, recordedAt)
    seen.current = recordedAt
    if (moved) onRecorded?.()
  }, [recordedAt, onRecorded])
}
