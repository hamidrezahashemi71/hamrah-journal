import { readAgrees } from '../../shared/live-guard/read-agrees.ts'
import { orderPairsOf } from '../../shared/order-halves.ts'
import type { OrderPairs } from '../../shared/pyramids.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { LiveSnapshot } from '../../shared/schemas/live.ts'
import type { Db } from '../db/connection.ts'
import { historyWindowFor } from '../http/deal-windows.ts'
import { recordMeasuredClock } from '../http/record-clock.ts'
import { clockSymbolFor } from '../repository/clock-symbol.ts'
import { listOrderPairs } from '../repository/executor-parts.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { InstrumentAuto } from '../terminal/instrument-auto.ts'
import { endsKeyOf, type EndsMark } from './judged-day.ts'
import type { AskCounts, ReadAsks } from './read-asks.ts'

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
 *
 * **And once for each of his «خواندن دوباره»** (GUARD-READ-1 G1, D-1147; `read-asks.ts`): an ask no read has answered is one
 * more reason to read — never on two ticks in a row (`ASK_GAP_TICKS`), never bypassing the minute a failed read is left, and
 * held a minute after a read that answered none: one that landed reported disconnected (B6), or one made for the ask alone
 * that did not land (B2). Such a read leaves the cache as it stood — no failed minute, no disagreement counted — so the ends
 * and the due moments read exactly as if he had not pressed (G1's review, finding 1). The asks raised so far are taken as
 * the read is SENT, before anything is awaited, so a press made while it is on its way is answered only by a later read.
 * **And every read that lands has its number** (`seq`), which the cards' look and the excursions key on, so whatever a read
 * finds — forced, after an end, at a due moment — becomes its card at that tick (B4).
 */

/** How long a failed deals read is left alone before it is tried again. */
export const RETRY_FAILED_READ_MS = 60_000

/**
 * His asks force a read on no two ticks in a row: a key held down costs one read in two ticks, never one on every tick (B2).
 * Counted in ticks, not on the injected clock, which stands on the simulator. Two ticks (10 s) keep a press read within the
 * page's 20-s bound even when it comes just after a forced read.
 */
export const ASK_GAP_TICKS = 2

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
  /** The number of `read` among the reads that landed in this run; 0 when none did. */
  readonly seq: number
}

/** The deals as the guard reads them, with the halves of his two-target sends (D-1241); without `pairs`, there are none. */
export type PairedDeals = DealsSnapshot & { readonly pairs?: OrderPairs }

/** A deals read, the moment it was asked for, the ends it followed and its number — null exactly when `read` is. */
export interface DealsRead {
  readonly read: PairedDeals | null
  readonly atMs: number | null
  readonly ends: string | null
  readonly seq: number | null
}

const NOT_READ: DealsRead = { read: null, atMs: null, ends: null, seq: null }

/** An ask no read has answered, and not held by a read that landed disconnected less than a minute ago (B2, B6). */
const askOwed = (counts: AskCounts | undefined, nowMs: number): boolean =>
  counts !== undefined && counts.asked > counts.done && (counts.heldAtMs === null || nowMs - counts.heldAtMs >= RETRY_FAILED_READ_MS)

/** What a deals read answers for: this login, at this balance, holding these positions. */
export const cacheKey = (snapshot: LiveSnapshot): string =>
  [snapshot.account.number, snapshot.account.balance_minor, ...snapshot.positions.map((position) => `${position.ticket}/${String(position.volume_lots_hundredths)}`)].join('|')

export function createDealsCache(deps: {
  readonly db: Db; readonly terminal: Pick<TerminalSource, 'readHistory'>; readonly instruments?: InstrumentAuto | undefined
  /** The account’s ended executor orders and its due moments (`EndsMark`) — lent by the wiring; core names no module. */
  readonly endsOf?: ((accountId: string) => EndsMark | null) | undefined
  /** His «خواندن دوباره»'s counts (`read-asks.ts`) — the guard's own; absent, no ask is ever owed. */
  readonly asks?: ReadAsks | undefined
}) {
  let cache: DealsCache | null = null
  /** The reads that landed in this run, counted: each one's `seq`. */
  let landed = 0
  /** The ticks since a read was sent while an ask was owed (`ASK_GAP_TICKS`). */
  let sinceAskRead = ASK_GAP_TICKS
  /** The reads in a row that did not answer for this one snapshot (HOTFIX-BASIS-1): the first is read again at once. */
  let disagreed = { key: '', count: 0 }

  async function dealsFor(account: Account, snapshot: LiveSnapshot, now: Date): Promise<DealsRead> {
    const key = cacheKey(snapshot)
    const nowMs = now.getTime()
    const kept = cache !== null && cache.key === key ? cache : null
    // What stands when no read lands now: the last one for this very snapshot, with its own moment and the ends it
    // followed — so the executor gives its readers none of it after a later end, while the day's figures stay (m2).
    const standing: DealsRead = kept !== null && kept.read !== null ? { read: kept.read, atMs: kept.atMs, ends: kept.ends, seq: kept.seq } : NOT_READ
    // DEALS-1: an executor order ended since the read was asked — it may miss a zero-net fill: read again, once.
    const mark = deps.endsOf?.(account.id) ?? null
    const ends = endsKeyOf(mark)
    const due = mark?.due ?? 0
    sinceAskRead += 1
    // His «خواندن دوباره», not yet answered (GUARD-READ-1) — and no read forced for it at the tick before.
    const owed = sinceAskRead >= ASK_GAP_TICKS && askOwed(deps.asks?.of(account.id), nowMs)
    if (kept !== null && kept.read !== null && kept.ends === ends && kept.due === due && !owed) return standing
    if (kept !== null && kept.failedAtMs !== null && nowMs - kept.failedAtMs < RETRY_FAILED_READ_MS) return standing
    const failed = (): DealsRead => ((cache = { key, ends: kept?.ends ?? ends, due: kept?.due ?? due, read: standing.read, atMs: kept?.atMs ?? nowMs, failedAtMs: nowMs, seq: kept?.seq ?? 0 }), standing)
    // A read for his ask alone — nothing else would read now: one that does not land answers nothing and holds the ask a
    // minute, the cache and the disagreement count as they stood, so nothing else is held or hastened by it (finding 1).
    const askOnly = kept !== null && kept.read !== null && kept.ends === ends && kept.due === due
    const held = (): DealsRead => (deps.asks?.held(account.id, nowMs), standing)
    if (owed) sinceAskRead = 0

    const window = historyWindowFor(account.opened_on, now)
    // With no deal yet, the clock is sampled from the newest card's symbol, so a fresh account is judged (D-764).
    const clockSymbol = clockSymbolFor(deps.db, account.id)
    // Every ask raised until now is this read's, taken before anything is awaited: a press during the read waits for the next.
    const taking = deps.asks?.take(account.id) ?? 0
    // Back, whatever it brought: a press from now joins an ask this read did not answer.
    const reading = await deps.terminal.readHistory(window.from, window.to, undefined, clockSymbol).finally(() => { deps.asks?.settled(account.id) })
    // The deals must be this login's: a terminal switched between the two reads answers for another account.
    const mine = reading.state === 'present' && reading.snapshot.account.number === snapshot.account.number
    if (mine) recordMeasuredClock(deps.db, account, reading.snapshot, now)
    // And whole: with a deal the connector refused, the day's money cannot be added up, so nothing is judged from it —
    // what a refused read meant before one deal stopped failing all of them (D-518).
    if (!(mine && reading.snapshot.deals_refused.length === 0)) return askOnly ? held() : ((disagreed = { key: '', count: 0 }), failed())
    // Newer than the snapshot: nothing is judged from the pair, and nothing is cached, so the next tick reads again.
    if (reading.snapshot.account.balance_minor !== snapshot.account.balance_minor) return askOnly ? held() : standing
    // Not holding the snapshot's trades — a close in one and not yet in the other (`read-agrees.ts`, D-1007): nothing is
    // judged from it. Read again at the next tick; a second in a row for this snapshot is a failed read, left a minute,
    // so a check that misjudged real data costs a visible "not read" — never a silent guess, never a read every tick.
    if (!readAgrees(snapshot.positions, reading.snapshot.deals)) {
      if (askOnly) return held()
      disagreed = { key, count: disagreed.key === key ? disagreed.count + 1 : 1 }
      return disagreed.count >= 2 ? failed() : standing
    }
    disagreed = { key: '', count: 0 }
    // Asked for after every end the ledger held: never stamped at or before the latest of them (a clock that stands).
    const atMs = Math.max(nowMs, (mark?.latestMs ?? -Infinity) + 1)
    landed += 1
    const seq = landed
    cache = { key, ends, due, read: reading.snapshot, atMs, failedAtMs: null, seq }
    // Reported disconnected (B6): kept as any read, its ends and due followed — but it answers no ask, held a minute.
    if (reading.snapshot.connected === false) deps.asks?.held(account.id, nowMs)
    else deps.asks?.answered(account.id, taking, atMs)
    // TERM-1 (D-831): the account's instruments confirmed by themselves, from this read — no trade, no press. One that is
    // confirmed is the clock's symbol from now on (`clock-symbol.ts`), so the next tick reads again and measures it.
    if (deps.instruments !== undefined && (await deps.instruments.look({ account, snapshot: reading.snapshot, now })).confirmed.length > 0) cache = null
    return { read: reading.snapshot, atMs, ends, seq }
  }

  // The pairs are read at every look, never kept with the deals: an order's number reaches the ledger after its fill can.
  return async (account: Account, snapshot: LiveSnapshot, now: Date): Promise<DealsRead> => {
    const found = await dealsFor(account, snapshot, now)
    if (found.read === null) return found
    const pairs = orderPairsOf(listOrderPairs(deps.db, account.id, snapshot.account.number), found.read.orders)
    return pairs.size === 0 ? found : { ...found, read: { ...found.read, pairs } }
  }
}
