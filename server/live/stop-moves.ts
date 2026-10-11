import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { linesMatchStops, stopWidenings } from '../../shared/live-guard/stop-widenings.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { LiveSnapshot } from '../../shared/schemas/live.ts'
import { recorderSources, type RecorderEvent, type RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import type { StopFileSource } from '../terminal/stop-files.ts'

/**
 * **The recorder's event files, read for R16** (5L-B1) — the tick's second read, beside the deals.
 *
 * - **Read when a stop changed, never on a quiet tick**: at the first tick, and whenever the open positions or any
 *   stop on them differ from the last read's. The poll only says *when to look*; what is judged is the recorder's own
 *   lines, so a restart reads the same widenings again and the alert's key fires none twice (Addendum B §12: never
 *   inferred from two polls).
 * - **A read is kept only when it is the whole story** (`data-integrity-reviewer`, 5L-B1). Today's file torn or
 *   unreadable is "not read" — R16 says unavailable, never "nothing happened". And a file whose newest line for a
 *   position does not hold the stop the terminal shows has not received the line yet: it is read again on the next
 *   tick, for up to a minute after the change, so a line the EA wrote late is not missed for the rest of the day.
 * - **A read that failed is retried no sooner than a minute later**, and R16 says "unavailable" meanwhile.
 * - **No event file for this login is `none`**: no recorder writes for it — an account where expert advisors are
 *   forbidden — and the rule is then not available there (D-385 keeps that a fact of the folder, never a setting).
 */
export interface StopMoves {
  read(input: {
    readonly snapshot: LiveSnapshot
    readonly deals: Pick<DealsSnapshot, 'deals' | 'opening_orders'> | null
    readonly dayStartUnix: number
    readonly now: Date
  }): Promise<GuardFacts['stops']>
  /** This login's event files as last read, and when — for the cards' stops (5L-B). Null when the read did not come back. */
  files(): { readonly entries: readonly RecorderFileEntry[] | null; readonly atMs: number }
}

/** How long a failed recorder read is left alone before it is tried again. */
export const RETRY_FAILED_STOPS_MS = 60_000

/** How long after a change the file is read on every tick while it does not yet say what the terminal says. */
export const SETTLE_STOPS_MS = 60_000

interface Cache {
  readonly key: string
  /** Null when the read did not come back, or today's file lost a line; `'none'` when it holds no file of this login. */
  readonly events: readonly RecorderEvent[] | 'none' | null
  readonly files: readonly RecorderFileEntry[] | null
  /** Whether the file's newest lines hold the stops the terminal showed. */
  readonly settled: boolean
  readonly atMs: number
  /** When this key was first seen. */
  readonly sinceMs: number
}

const keyOf = (snapshot: LiveSnapshot): string =>
  [snapshot.account.number, ...snapshot.positions.map((position) => `${position.ticket}/${String(position.stop_scaled)}`)].join('|')

export function createStopMoves(source: Pick<StopFileSource, 'readRecorderFiles'>): StopMoves {
  let cache: Cache | null = null

  function fresh(key: string, nowMs: number): boolean {
    if (cache === null || cache.key !== key) return false
    if (cache.events === null) return nowMs - cache.atMs < RETRY_FAILED_STOPS_MS
    return cache.settled || nowMs - cache.sinceMs >= SETTLE_STOPS_MS
  }

  async function eventsFor(snapshot: LiveSnapshot, dayStartUnix: number, now: Date): Promise<Cache['events']> {
    const key = keyOf(snapshot)
    const nowMs = now.getTime()
    if (cache !== null && fresh(key, nowMs)) return cache.events

    const login = snapshot.account.number
    const files = await source.readRecorderFiles(login)
    const mine = files?.filter((file) => file.name.startsWith(`events-${String(login)}-`))
    const sources = mine === undefined || mine.length === 0 ? null : recorderSources(mine)
    const events = mine === undefined ? null
      : sources === null ? 'none'
        // A line lost from today's file may be the very one that widened a stop: the day is not read.
        : sources.gapDays.includes(brokerDayOfUnix(dayStartUnix)) ? null : sources.events
    cache = {
      key, events, files: mine ?? null, atMs: nowMs,
      settled: events === null || events === 'none' || linesMatchStops(login, snapshot.positions, events),
      sinceMs: cache !== null && cache.key === key ? cache.sinceMs : nowMs,
    }
    return events
  }

  return {
    files: () => ({ entries: cache?.files ?? null, atMs: cache?.atMs ?? 0 }),
    async read({ snapshot, deals, dayStartUnix, now }) {
      const events = await eventsFor(snapshot, dayStartUnix, now)
      if (events === null) return { state: 'unread' }
      if (events === 'none') return { state: 'none' }
      return {
        state: 'read',
        widenings: stopWidenings({
          login: snapshot.account.number, positions: snapshot.positions, events, dayStartUnix,
          deals: deals?.deals ?? [], openingOrders: deals?.opening_orders ?? [],
        }),
      }
    },
  }
}
