import { readAgrees } from '../../shared/live-guard/read-agrees.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { LiveSnapshot } from '../../shared/schemas/live.ts'
import type { Db } from '../db/connection.ts'
import { historyWindowFor } from '../http/deal-windows.ts'
import { recordMeasuredClock } from '../http/record-clock.ts'
import { clockSymbolFor } from '../repository/clock-symbol.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { InstrumentAuto } from '../terminal/instrument-auto.ts'
import { endsKeyOf, type EndsMark } from './judged-day.ts'

/**
 * **The live guard's read of the account's deals, kept until something happens** (5L-A) — moved out of `tick.ts`
 * whole, unchanged, when 5L-D's two looks would have taken that file past the ~250-line rule.
 *
 * The read waits ~1.5 s inside the connector (it measures the broker's clock), so it is made at the first tick and
 * then only when the balance or the set of open positions differs from the last read's. A failed read is retried no
 * sooner than a minute later. The deals must answer for the very balance the snapshot holds, and for its open positions
 * (HOTFIX-BASIS-1) — see the reasons inline.
 *
 * **And read again after every executor-order end** (DEALS-1, D-1048): a part fill closed at exactly zero net changes
 * neither the balance nor the positions, and the EA answers REMOVED or EXPIRED from the order's state (D-718) — so the
 * account's ended orders (`endsOf`, the executor's ledger: how many, and the latest) are part of what a read answers for,
 * and a new end is one read, whatever the clock does. Each read is handed on with the ends it followed and the moment it
 * was asked for — never earlier than just after the latest of those ends: on a clock that stands (the simulator's whole
 * minute) an end and the read it forced share a stamp, and the read is known to have come after.
 *
 * **And once for each due moment** (EXEC-SENT-1, D-1104): the executor's count of moments that need a read though nothing
 * changed (`EndsMark.due` — a resting order moves neither the balance nor the positions). Beside the ends, never among
 * them: a read kept while one is still to be made answers for every end it followed. One that fails keeps the old count,
 * as it keeps the old ends, and is tried again a minute on.
 */

/** How long a failed deals read is left alone before it is tried again. */
export const RETRY_FAILED_READ_MS = 60_000

interface DealsCache {
  readonly key: string
  /** The ended orders the read followed (`endsKeyOf`) — another end since, and it is asked again. */
  readonly ends: string
  /** The due moments the read followed (`EndsMark.due`) — another since, and it is asked again. */
  readonly due: number
  /** The last read that landed for this key; null when none did. */
  readonly read: DealsSnapshot | null
  /** When `read` was asked for, never before just after the ends it followed; with no read landed, unused. */
  readonly atMs: number
  /** When the last read that did not land was asked for (retried a minute on); null when the last one landed. */
  readonly failedAtMs: number | null
}

/** A deals read, the moment it was asked for and the ends it followed — `atMs` and `ends` are null exactly when `read` is. */
export interface DealsRead {
  readonly read: DealsSnapshot | null
  readonly atMs: number | null
  readonly ends: string | null
}

const NOT_READ: DealsRead = { read: null, atMs: null, ends: null }

/** What a deals read answers for: this login, at this balance, holding these positions. */
export const cacheKey = (snapshot: LiveSnapshot): string =>
  [snapshot.account.number, snapshot.account.balance_minor, ...snapshot.positions.map((position) => `${position.ticket}/${String(position.volume_lots_hundredths)}`)].join('|')

export function createDealsCache(deps: {
  readonly db: Db; readonly terminal: Pick<TerminalSource, 'readHistory'>; readonly instruments?: InstrumentAuto | undefined
  /** The account’s ended executor orders and its due moments (`EndsMark`) — lent by the wiring; core names no module. */
  readonly endsOf?: ((accountId: string) => EndsMark | null) | undefined
}) {
  let cache: DealsCache | null = null
  /** The reads in a row that did not answer for this one snapshot (HOTFIX-BASIS-1): the first is read again at once. */
  let disagreed = { key: '', count: 0 }

  return async function dealsFor(account: Account, snapshot: LiveSnapshot, now: Date): Promise<DealsRead> {
    const key = cacheKey(snapshot)
    const nowMs = now.getTime()
    const kept = cache !== null && cache.key === key ? cache : null
    // What stands when no read lands now: the last one for this very snapshot, with its own moment and the ends it
    // followed — so the executor gives its readers none of it after a later end, while the day's figures stay (m2).
    const standing: DealsRead = kept !== null && kept.read !== null ? { read: kept.read, atMs: kept.atMs, ends: kept.ends } : NOT_READ
    // DEALS-1: an executor order ended since the read was asked — it may miss a zero-net fill: read again, once.
    const mark = deps.endsOf?.(account.id) ?? null
    const ends = endsKeyOf(mark)
    const due = mark?.due ?? 0
    if (kept !== null && kept.read !== null && kept.ends === ends && kept.due === due) return standing
    if (kept !== null && kept.failedAtMs !== null && nowMs - kept.failedAtMs < RETRY_FAILED_READ_MS) return standing
    const failed = (): DealsRead => ((cache = { key, ends: kept?.ends ?? ends, due: kept?.due ?? due, read: standing.read, atMs: kept?.atMs ?? nowMs, failedAtMs: nowMs }), standing)

    const window = historyWindowFor(account.opened_on, now)
    // With no deal yet, the clock is sampled from the newest card's symbol, so a fresh account is judged (D-764).
    const reading = await deps.terminal.readHistory(window.from, window.to, undefined, clockSymbolFor(deps.db, account.id))
    // The deals must be this login's: a terminal switched between the two reads answers for another account.
    const mine = reading.state === 'present' && reading.snapshot.account.number === snapshot.account.number
    if (mine) recordMeasuredClock(deps.db, account, reading.snapshot, now)
    // And whole: with a deal the connector refused, the day's money cannot be added up, so nothing is judged from it —
    // what a refused read meant before one deal stopped failing all of them (D-518).
    if (!(mine && reading.snapshot.deals_refused.length === 0)) return ((disagreed = { key: '', count: 0 }), failed())
    // Newer than the snapshot: nothing is judged from the pair, and nothing is cached, so the next tick reads again.
    if (reading.snapshot.account.balance_minor !== snapshot.account.balance_minor) return standing
    // Not holding the snapshot's trades — a close in one and not yet in the other (`read-agrees.ts`, D-1007): nothing is
    // judged from it. Read again at the next tick; a second in a row for this snapshot is a failed read, left a minute,
    // so a check that misjudged real data costs a visible "not read" — never a silent guess, never a read every tick.
    if (!readAgrees(snapshot.positions, reading.snapshot.deals)) {
      disagreed = { key, count: disagreed.key === key ? disagreed.count + 1 : 1 }
      return disagreed.count >= 2 ? failed() : standing
    }
    disagreed = { key: '', count: 0 }
    // Asked for after every end the ledger held: never stamped at or before the latest of them (a clock that stands).
    const atMs = Math.max(nowMs, (mark?.latestMs ?? -Infinity) + 1)
    cache = { key, ends, due, read: reading.snapshot, atMs, failedAtMs: null }
    // TERM-1 (D-831): the account's instruments confirmed by themselves, from this read — no trade, no press. One that is
    // confirmed is the clock's symbol from now on (`clock-symbol.ts`), so the next tick reads again and measures it.
    if (deps.instruments !== undefined && (await deps.instruments.look({ account, snapshot: reading.snapshot, now })).confirmed.length > 0) cache = null
    return { read: reading.snapshot, atMs, ends }
  }
}
