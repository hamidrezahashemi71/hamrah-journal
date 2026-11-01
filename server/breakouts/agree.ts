/**
 * **Two equal reads a full minute apart, of one unbroken watch — the one rule BRK-1's fill and BRK-2's stamp keep**
 * (D-880; BRK-2's D-878/D-879, carried to BRK-1 by SIM-4's item 01). A row each pass writes is frozen for good, and a
 * terminal just started, or a laptop just woken, may still be filling its own M1 history — so a figure is kept only
 * when the same figure was read 60 to 119 seconds before, and every first read is forgotten by a look that is not
 * watching, by a read that failed, and by one too old to agree with.
 *
 * **Timed on the host's clock, never the broker's** (the owner's ruling of 2026-11-01): what the pair guards against is
 * a real process catching up, and in the simulator the broker clock is the replay's — it moves 120–180 s per 5-second
 * tick at 30×, and not at all while paused — so a broker-clock pair never formed there. His journal hands it `Date.now`
 * (the broker clock is the host's plus an offset, one pace — nothing changes); the simulator, its real clock. Each look
 * reads the clock once and passes the same `atMs` to every call.
 */
export const MINUTE_MS = 60_000

export interface Agreement {
  /** A look not watching this login: every first read is forgotten — the next look starts a new watch. */
  unwatched(): void
  /** At most one read per group a minute: true when the group may be read at `atMs`, which is then its last read. */
  mayRead(group: string, atMs: number): boolean
  /** This read of `item` is `key`: true when the same was read 60–119 s before (and the pair is spent); else this one is the first. */
  agrees(item: string, key: string, atMs: number): boolean
  /** A read that said nothing of `item` (failed, waiting, binned): its first read is forgotten. */
  forget(item: string): void
}

export function createAgreement(): Agreement {
  const readAt = new Map<string, number>()
  const first = new Map<string, { readonly atMs: number; readonly key: string }>()
  return {
    unwatched() {
      first.clear()
    },
    mayRead(group, atMs) {
      // A clock stepped back (NTP) is no reason to stop reading until it catches up: a gap below zero reads now.
      const since = atMs - (readAt.get(group) ?? Number.NEGATIVE_INFINITY)
      if (since >= 0 && since < MINUTE_MS) return false
      readAt.set(group, atMs)
      return true
    },
    agrees(item, key, atMs) {
      const before = first.get(item)
      const apart = before === undefined ? null : atMs - before.atMs
      if (before?.key === key && apart !== null && apart >= MINUTE_MS && apart < 2 * MINUTE_MS) {
        first.delete(item)
        return true
      }
      // A first read — or one too old to agree with, or "before" a clock stepped back: this one is the first.
      if (before?.key !== key || (apart !== null && (apart >= MINUTE_MS || apart < 0))) first.set(item, { atMs, key })
      return false
    },
    forget(item) {
      first.delete(item)
    },
  }
}
