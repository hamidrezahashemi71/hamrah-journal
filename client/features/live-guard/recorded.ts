import { useEffect, useRef } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'

/**
 * **A card the guard wrote by itself appears without a reload** (5L-B). The guard's status says when it last wrote a
 * card; the day view reads that status every five seconds already (`useAlerts`), so when the instant moves it re-reads
 * its cards and the reconciliation — the page's own `reloadAfterWrite`, exactly as after a save of his.
 *
 * No second channel and no second timer: one more field on the read that was already repeating.
 */

/**
 * When the guard watching this account last wrote a card, or stored a stop or target move (FIELD-1G, D-623) — one
 * stamp of the two, so either moving re-reads the day once; null when it has written neither, or is not watching this
 * account.
 */
export function guardWriteOf(guard: GuardStatus, accountId: string): string | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return null
  if (guard.recorded_at === null && guard.moves_at === null) return null
  return `${guard.recorded_at ?? ''}|${guard.moves_at ?? ''}`
}

/**
 * Whether the page should re-read: the instant is there and is not the one last seen. `seen` is `undefined` before the
 * first answer, which never asks for a re-read — the page has only just read everything.
 */
export function hasRecordedSince(seen: string | null | undefined, now: string | null): boolean {
  return seen !== undefined && now !== null && now !== seen
}

/** Calls `onRecorded` each time the guard's last write — a card or a level move — moves. `guard` is null until the first answer. */
export function useRecorded(guard: GuardStatus | null, accountId: string, onRecorded: (() => void) | undefined): void {
  const seen = useRef<string | null | undefined>(undefined)
  const recordedAt = guard === null ? undefined : guardWriteOf(guard, accountId)
  useEffect(() => {
    if (recordedAt === undefined) return
    const moved = hasRecordedSince(seen.current, recordedAt)
    seen.current = recordedAt
    if (moved) onRecorded?.()
  }, [recordedAt, onRecorded])
}
