import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Theme } from '../../shared/theme.ts'
import { busyUntilAfter } from '../domain/tips/hold.ts'

/** The open positions the guard read for this account — null when it watches another, or none. */
export const openCountOf = (status: GuardStatus, accountId: string): number | null =>
  status.state === 'watching' && status.account_id === accountId ? (status.open_positions ?? null) : null

/**
 * **What the tips keep in memory, never in the journal** (MENTOR-1B) — three facts of this run of the server:
 *
 * - **The day's first look** per account and broker day — the rotation's start (R4) — and the moments a look has asked
 *   (PRE_SESSION's "first open" is the first look that asks it). After a restart both start over — said in the D-row;
 *   nothing is lost but a PRE_SESSION asked again, which its once-a-day rule refuses when it was shown.
 * - **The moments dropped** while a position was open (spec rule 1: dropped, not queued) — the same restart caveat:
 *   a dropped moment whose fact still holds may be asked once more after one.
 * - **The page's presence**: an open dialog (order entry) and its theme — `hold.ts` decides what it holds.
 * - **The open-position count's last change**, which the rotation keeps a minute's quiet after.
 */
export interface TipMemory {
  /** Records the look; answers whether it was the day's first, and when that first one was. */
  look(accountId: string, day: string, atMs: number): { readonly first: boolean; readonly firstAtMs: number }
  firstLookAtMs(accountId: string, day: string): number | null
  /** Whether a look has asked this moment today — PRE_SESSION's "first open" is the first look that asks it. */
  asked(accountId: string, day: string, code: string): boolean
  markAsked(accountId: string, day: string, codes: readonly string[]): void
  dropped(accountId: string, day: string): ReadonlySet<string>
  drop(accountId: string, day: string, codes: readonly string[]): void
  report(presence: { readonly busy: boolean; readonly theme: Theme }, nowMs: number): void
  busyUntilMs(): number | null
  theme(): Theme
  /** Notes the open-position count the guard read; answers when it last changed. */
  positions(accountId: string, count: number | null, nowMs: number): number | null
}

export function createTipMemory(): TipMemory {
  const firstLooks = new Map<string, number>()
  const drops = new Map<string, Set<string>>()
  const askedCodes = new Map<string, Set<string>>()
  const counts = new Map<string, { readonly count: number; readonly changedAtMs: number | null }>()
  let busy = false
  let busyUntil: number | null = null
  let theme: Theme = 'dark'
  const key = (accountId: string, day: string): string => `${accountId}|${day}`
  return {
    look(accountId, day, atMs) {
      const before = firstLooks.get(key(accountId, day))
      if (before !== undefined) return { first: false, firstAtMs: before }
      firstLooks.set(key(accountId, day), atMs)
      return { first: true, firstAtMs: atMs }
    },
    firstLookAtMs: (accountId, day) => firstLooks.get(key(accountId, day)) ?? null,
    asked: (accountId, day, code) => askedCodes.get(key(accountId, day))?.has(code) ?? false,
    markAsked(accountId, day, codes) {
      if (codes.length === 0) return
      askedCodes.set(key(accountId, day), new Set([...(askedCodes.get(key(accountId, day)) ?? []), ...codes]))
    },
    dropped: (accountId, day) => drops.get(key(accountId, day)) ?? new Set(),
    drop(accountId, day, codes) {
      if (codes.length === 0) return
      drops.set(key(accountId, day), new Set([...(drops.get(key(accountId, day)) ?? []), ...codes]))
    },
    report(presence, nowMs) {
      busyUntil = busyUntilAfter(presence, busy, busyUntil, nowMs)
      busy = presence.busy
      theme = presence.theme
    },
    busyUntilMs: () => busyUntil,
    theme: () => theme,
    positions(accountId, count, nowMs) {
      const before = counts.get(accountId)
      if (count === null) return before?.changedAtMs ?? null
      const changedAtMs = before === undefined ? null : before.count === count ? before.changedAtMs : nowMs
      counts.set(accountId, { count, changedAtMs })
      return changedAtMs
    },
  }
}
