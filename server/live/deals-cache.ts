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

/**
 * **The live guard's read of the account's deals, kept until something happens** (5L-A) — moved out of `tick.ts`
 * whole, unchanged, when 5L-D's two looks would have taken that file past the ~250-line rule.
 *
 * The read waits ~1.5 s inside the connector (it measures the broker's clock), so it is made at the first tick and
 * then only when the balance or the set of open positions differs from the last read's. A failed read is retried no
 * sooner than a minute later. The deals must answer for the very balance the snapshot holds, and for its open positions
 * (HOTFIX-BASIS-1) — see the reasons inline.
 */

/** How long a failed deals read is left alone before it is tried again. */
export const RETRY_FAILED_READ_MS = 60_000

interface DealsCache {
  readonly key: string
  /** Null when the read did not come back as deals. */
  readonly read: DealsSnapshot | null
  readonly atMs: number
}

/** What a deals read answers for: this login, at this balance, holding these positions. */
export const cacheKey = (snapshot: LiveSnapshot): string =>
  [snapshot.account.number, snapshot.account.balance_minor, ...snapshot.positions.map((position) => `${position.ticket}/${String(position.volume_lots_hundredths)}`)].join('|')

export function createDealsCache(deps: { readonly db: Db; readonly terminal: Pick<TerminalSource, 'readHistory'>; readonly instruments?: InstrumentAuto | undefined }) {
  let cache: DealsCache | null = null
  /** The reads in a row that did not answer for this one snapshot (HOTFIX-BASIS-1): the first is read again at once. */
  let disagreed = { key: '', count: 0 }

  return async function dealsFor(account: Account, snapshot: LiveSnapshot, now: Date): Promise<DealsCache['read']> {
    const key = cacheKey(snapshot)
    const fresh = cache !== null && cache.key === key && (cache.read !== null || now.getTime() - cache.atMs < RETRY_FAILED_READ_MS)
    if (cache !== null && fresh) return cache.read

    const window = historyWindowFor(account.opened_on, now)
    // With no deal yet, the clock is sampled from the newest card's symbol, so a fresh account is judged (D-764).
    const reading = await deps.terminal.readHistory(window.from, window.to, undefined, clockSymbolFor(deps.db, account.id))
    // The deals must be this login's: a terminal switched between the two reads answers for another account.
    const mine = reading.state === 'present' && reading.snapshot.account.number === snapshot.account.number
    if (mine) recordMeasuredClock(deps.db, account, reading.snapshot, now)
    // And whole: with a deal the connector refused, the day's money cannot be added up, so nothing is judged from it —
    // what a refused read meant before one deal stopped failing all of them (D-518).
    const usable = mine && reading.snapshot.deals_refused.length === 0
    // Newer than the snapshot: nothing is judged from the pair, and nothing is cached, so the next tick reads again.
    if (usable && reading.snapshot.account.balance_minor !== snapshot.account.balance_minor) return null
    // Not holding the snapshot's trades — a close in one and not yet in the other (`read-agrees.ts`, D-1007): nothing is
    // judged from it. Read again at the next tick; a second in a row for this snapshot is a failed read, left a minute,
    // so a check that misjudged real data costs a visible "not read" — never a silent guess, never a read every tick.
    if (usable && !readAgrees(snapshot.positions, reading.snapshot.deals)) {
      disagreed = { key, count: disagreed.key === key ? disagreed.count + 1 : 1 }
      if (disagreed.count >= 2) cache = { key, read: null, atMs: now.getTime() }
      return null
    }
    disagreed = { key: '', count: 0 }
    cache = { key, read: usable ? reading.snapshot : null, atMs: now.getTime() }
    // TERM-1 (D-831): the account's instruments confirmed by themselves, from this read — no trade, no press. One that is
    // confirmed is the clock's symbol from now on (`clock-symbol.ts`), so the next tick reads again and measures it.
    const read = cache.read
    if (usable && deps.instruments !== undefined && (await deps.instruments.look({ account, snapshot: reading.snapshot, now })).confirmed.length > 0) cache = null
    return read
  }
}
