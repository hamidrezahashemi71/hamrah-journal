import type { Deal } from './schemas/deal.ts'

/**
 * **Which positions are legs of one pyramid — derived from MetaTrader's deals, and from nothing else** (5L-B2;
 * Addendum B §7). Pure. The day sync proposes a `#trade`'s pyramid from it and the live guard counts a pyramid's adds
 * from it, so the two can never disagree about what a leg is.
 *
 * A pyramid is positions of **one symbol and one direction, each opened while an earlier leg was still open** — the
 * account is hedging-mode, so every leg is its own position. A leg is open from its first opening deal until the
 * closing deal that takes the last of its volume; a partial close leaves it open. A position opened in the very second
 * the last leg closed begins a new pyramid.
 *
 *   pyramid_id   the `DEAL:` ticket of leg 1's opening deal — the ticket a `#trade` card already holds
 *   leg_index    1 for the first leg, counted by opening time; a leg that has since closed keeps its number
 *
 * **Unknown, never guessed.** A position whose opening deal is not in the read (it closes here, and opened before the
 * read began) was open from before every stamp in it, so a later position of its symbol and direction may be its add —
 * and the pyramid has no leg 1 to be named after. Such a position, and every leg that joins it, is `unknown`. So is
 * anything touching a reversal (`INOUT`), which a hedging account never produces. A position that closes here without
 * its opening is taken as closed by its last closing deal in the read.
 *
 * **The two halves of a two-target plan are one leg** (PLAN-PARTS-2, D-1241): two positions of one entry and one decision. The half
 * that opened later takes the earlier one's `pyramid_id` and `leg_index`, and names it (`half_of`); a position added after them is
 * the next leg. Which two orders are halves the deals cannot say, so it is handed in (`pairs`, from the executor's ledger); each
 * position's own opening deal names its order. The earlier half is whichever opened first, so its number never changes afterwards.
 */
export type PyramidLeg =
  | { readonly state: 'leg'; readonly pyramid_id: string; readonly leg_index: number; readonly half_of?: number }
  | { readonly state: 'unknown' }

/** The order of a send's second half → the order of its first, both as MetaTrader numbers them. */
export type OrderPairs = ReadonlyMap<number, number>
const NO_PAIRS: OrderPairs = new Map()

interface Seen {
  readonly position_id: number
  readonly symbol: string
  direction: 'LONG' | 'SHORT' | null
  /** Null when the opening deal is not in the read. */
  opened: { readonly ticket: string; readonly at: number; readonly order: number } | null
  opened_hundredths: number
  closed_hundredths: number
  /** The stamp of the closing deal that took the last of the volume; null while some is open. */
  closed_at: number | null
  last_close_at: number | null
  reversed: boolean
}

const OPENED_BY = { BUY: 'LONG', SELL: 'SHORT' } as const
const CLOSED_BY = { BUY: 'SHORT', SELL: 'LONG' } as const

function positionsOf(deals: readonly Deal[]): Seen[] {
  const byId = new Map<number, Seen>()
  const ordered = [...deals].sort((a, b) => a.broker_time_unix - b.broker_time_unix || a.ticket.localeCompare(b.ticket))
  for (const deal of ordered) {
    const seen = byId.get(deal.position_id) ?? {
      position_id: deal.position_id, symbol: deal.symbol, direction: null, opened: null, opened_hundredths: 0, closed_hundredths: 0,
      closed_at: null, last_close_at: null, reversed: false,
    }
    byId.set(deal.position_id, seen)
    if (deal.entry === 'INOUT') {
      seen.reversed = true
    } else if (deal.entry === 'IN') {
      seen.direction ??= OPENED_BY[deal.deal_type]
      seen.opened ??= { ticket: deal.ticket, at: deal.broker_time_unix, order: deal.order }
      seen.opened_hundredths += deal.volume_lots_hundredths
    } else {
      seen.direction ??= CLOSED_BY[deal.deal_type]
      seen.closed_hundredths += deal.volume_lots_hundredths
      seen.last_close_at = deal.broker_time_unix
      if (seen.opened !== null && seen.closed_hundredths >= seen.opened_hundredths) seen.closed_at ??= deal.broker_time_unix
    }
  }
  return [...byId.values()]
}

const areHalves = (a: Seen, b: Seen, pairs: OrderPairs): boolean =>
  a.opened !== null && b.opened !== null && (pairs.get(a.opened.order) === b.opened.order || pairs.get(b.opened.order) === a.opened.order)

/** Every position the deals name, by its position id. */
export function pyramidsOf(deals: readonly Deal[], pairs: OrderPairs = NO_PAIRS): ReadonlyMap<number, PyramidLeg> {
  const legs = new Map<number, PyramidLeg>()
  const groups = new Map<string, Seen[]>()
  for (const seen of positionsOf(deals)) {
    const key = `${seen.symbol} ${seen.direction ?? ''}`
    groups.set(key, [...(groups.get(key) ?? []), seen])
  }

  for (const group of groups.values()) {
    // A position with no opening in the read was open before every stamp in it: it stands first.
    const known = (seen: Seen): boolean => seen.opened !== null && !seen.reversed
    const openedAt = (seen: Seen): number => (known(seen) ? seen.opened?.at ?? 0 : 0)
    const closedAt = (seen: Seen): number | null => (known(seen) ? seen.closed_at : seen.last_close_at)
    const ordered = [...group].sort((a, b) => openedAt(a) - openedAt(b) || a.position_id - b.position_id)

    let pyramid: { id: string | null; members: Seen[]; legs: number } | null = null
    for (const seen of ordered) {
      const at = openedAt(seen)
      const joins: boolean = pyramid !== null && pyramid.members.some((member) => {
        const closed = closedAt(member)
        return closed === null || closed > at
      })
      if (pyramid === null || !joins) pyramid = { id: known(seen) ? seen.opened?.ticket ?? null : null, members: [], legs: 0 }
      const half = pyramid.members.find((member) => areHalves(member, seen, pairs))
      pyramid.members.push(seen)
      const first = half === undefined ? undefined : legs.get(half.position_id)
      if (half !== undefined && first?.state === 'leg') {
        legs.set(seen.position_id, { ...first, half_of: half.position_id })
        continue
      }
      pyramid.legs += 1
      legs.set(seen.position_id, pyramid.id === null || !known(seen)
        ? { state: 'unknown' }
        : { state: 'leg', pyramid_id: pyramid.id, leg_index: pyramid.legs })
    }
  }
  return legs
}
