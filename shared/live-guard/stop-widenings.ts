import { sideOfDeal, type Deal, type OpeningOrder } from '../schemas/deal.ts'
import type { LivePosition } from '../schemas/live.ts'
import type { RecorderEvent } from '../stops/recorder-file.ts'
import { scaledOf } from '../stops/stop-values.ts'
import { numberOfTicket, positionSubject } from './facts.ts'

/**
 * **The stops the recorder saw moved away from price** (R16, 5L-B1; Addendum B §5). Pure.
 *
 * A recorder line holds the stop as it is now, never the one before (D-314), so a widening is read off two readings of
 * one position in time order: the stop its opening order carried, then each `POSITION` and `STARTUP` line. **The
 * later one further from price is a widening** — for a long a lower stop, for a short a higher one.
 *
 * - A lost line, or a stretch the EA was off for, can hide a move; it cannot invent one. Two readings are both facts,
 *   so the stop IS further away than it was, whatever happened between them.
 * - A stop removed is not a widening: that is R3's alert. A reading that cannot be read at the position's scale starts
 *   the comparison again from the next.
 * - The line's own stamp names the widening, so the same line is the same alert on every read and after a restart.
 * - **A position that has already closed is still judged** (`data-integrity-reviewer`, 5L-B1): a stop widened and then
 *   hit inside one tick is in the file and no longer in the terminal. Its side and scale are its opening deal's; with
 *   no opening deal in the read it is left out, never guessed.
 */
export interface Widening {
  /** The position's ticket, as `/live` names it. */
  readonly ticket: string
  readonly symbol: string
  readonly price_scale: number
  readonly from_scaled: number
  readonly to_scaled: number
  /** The line's own stamp, on the broker's clock. */
  readonly broker_time_unix: number
}

type Leg = Pick<LivePosition, 'ticket' | 'symbol' | 'direction' | 'price_scale'>

export function stopWidenings(input: {
  readonly login: number
  readonly positions: readonly LivePosition[]
  readonly events: readonly RecorderEvent[]
  /** The account's deals and the stops their opening orders carried; empty when not read. */
  readonly deals: readonly Deal[]
  readonly openingOrders: readonly OpeningOrder[]
  /** Only a line stamped from here on is today's. */
  readonly dayStartUnix: number
}): Widening[] {
  const mine = input.events.filter((event) => event.account === input.login && event.type !== 'EXIT')
  const open = new Set(input.positions.map((position) => position.ticket))
  const openingOf = (ticket: string): Deal | undefined =>
    input.deals.find((deal) => positionSubject(deal.position_id) === ticket && sideOfDeal(deal.entry) === 'opening')

  // Positions with a line of today's that the terminal no longer holds: judged by what their opening deal says of them.
  const closed: Leg[] = [...new Set(mine.filter((event) => event.broker_time_msc >= input.dayStartUnix * 1000).map((event) => positionSubject(event.position)))]
    .filter((ticket) => !open.has(ticket))
    .flatMap((ticket) => {
      const opening = openingOf(ticket)
      return opening === undefined ? [] : [{ ticket, symbol: opening.symbol, direction: opening.deal_type === 'BUY' ? 'LONG' as const : 'SHORT' as const, price_scale: opening.price_scale }]
    })

  return [...input.positions, ...closed].flatMap((leg) => {
    const number = Number(numberOfTicket(leg.ticket))
    const lines = mine.filter((event) => event.position === number).sort((a, b) => a.broker_time_msc - b.broker_time_msc)
    const opening = openingOf(leg.ticket)
    const order = opening === undefined ? undefined : input.openingOrders.find((one) => one.order === opening.order)

    const found: Widening[] = []
    // The stop the opening order carried: a price, null for none, `'unreadable'` when the order was not read.
    let before: number | null | 'unreadable' = order === undefined ? 'unreadable' : order.stop_scaled
    for (const line of lines) {
      const now = scaledOf(line.sl, leg.price_scale)
      const broker_time_unix = Math.floor(line.broker_time_msc / 1000)
      if (typeof before === 'number' && typeof now === 'number' && broker_time_unix >= input.dayStartUnix) {
        const wider = leg.direction === 'LONG' ? now < before : now > before
        if (wider) found.push({ ticket: leg.ticket, symbol: leg.symbol, price_scale: leg.price_scale, from_scaled: before, to_scaled: now, broker_time_unix })
      }
      before = now
    }
    return found
  })
}

/**
 * **Does the file say what the terminal says?** For every open position that has a line, its newest line must hold the
 * stop the position holds now. When it does not, the line that changed it has not been written yet — the EA appends on
 * the transaction and retries a failed append five seconds later — so the read is not the whole story and is made
 * again (`server/live/stop-moves.ts`). A position with no line is consistent: a stop its order carried writes none.
 */
export function linesMatchStops(login: number, positions: readonly LivePosition[], events: readonly RecorderEvent[]): boolean {
  return positions.every((position) => {
    const number = Number(numberOfTicket(position.ticket))
    const newest = events
      .filter((event) => event.account === login && event.position === number && event.type !== 'EXIT')
      .reduce<RecorderEvent | null>((latest, event) => (latest === null || event.broker_time_msc >= latest.broker_time_msc ? event : latest), null)
    return newest === null || scaledOf(newest.sl, position.price_scale) === position.stop_scaled
  })
}
