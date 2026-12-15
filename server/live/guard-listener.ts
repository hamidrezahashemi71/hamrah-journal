import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { LastSnapshot } from './last-positions.ts'

/** What a listener is handed after the guard's tick: the status as the tick left it, and the guard's last `/live` read. */
export interface GuardSeen {
  readonly status: GuardStatus
  readonly live: LastSnapshot | null
}

/**
 * **A listener after the guard** (SCAN-1, D-1191) — core's one named hook for work that must never stand in front of the
 * guard's own MetaTrader read: called after every tick, whatever the tick did (`loopTick`'s `after`, beside DESK-NOTIFY-1's
 * fills and ORDER-END-1's ends), each in its own try. It is handed what the guard already read and never reads `/live`
 * itself. Synchronous: a listener that has work to do starts it and returns — it adds only its own milliseconds after the
 * tick and cannot fail it. Names no module: whoever composes the journal hands the listeners in (`LiveGuardWiring`).
 */
export interface GuardListener {
  afterGuard(now: Date, seen: GuardSeen): void
}

/**
 * The listeners as `loopTick`'s `after` items: each reads `seen` and `now` at its own call — after the tick, so the status
 * is the one the tick left.
 */
export function afterGuardOf(listeners: readonly GuardListener[], seen: () => GuardSeen, now: () => Date): (() => void)[] {
  return listeners.map((listener) => () => {
    listener.afterGuard(now(), seen())
  })
}
