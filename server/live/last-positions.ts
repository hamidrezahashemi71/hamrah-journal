import type { LivePosition, LiveSnapshot } from '../../shared/schemas/live.ts'
import type { LiveSource } from '../terminal/live-source.ts'

/** The guard's last whole `GET /live` answer, and the moment it came back (SCAN-1, D-1191). */
export interface LastSnapshot {
  readonly snapshot: LiveSnapshot
  readonly atMs: number
}

/**
 * **The guard's own `GET /live`, remembering what it last found** (SIG-A engine, D-860; SCAN-1, D-1191). The guard reads
 * every tick; the condition engine needs to know which positions MetaTrader holds, and a listener after the guard the
 * whole answer with its moment — so they are handed the guard's last read rather than reading again (one channel, one
 * timer: D-857). Both null until a read has come back, and after any read that found no terminal or could not be read:
 * then no plan is taken to hold a position, and no account's figures are taken as read.
 */
export interface RememberingLive extends LiveSource {
  openPositions(): readonly LivePosition[] | null
  lastSnapshot(): LastSnapshot | null
}

/** @param nowMs the clock the moment is read from — the one the guard's status is stamped by (`mount.ts`). */
export function rememberingPositions(source: LiveSource, nowMs: () => number): RememberingLive {
  let last: LastSnapshot | null = null
  return {
    async readLive(signal) {
      const reading = await source.readLive(signal)
      last = reading.state === 'present' ? { snapshot: reading.snapshot, atMs: nowMs() } : null
      return reading
    },
    openPositions: () => last?.snapshot.positions ?? null,
    lastSnapshot: () => last,
  }
}
