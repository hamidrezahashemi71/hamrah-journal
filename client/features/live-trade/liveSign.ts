import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { isOpenTrade } from '../../../shared/trade-open.ts'
import type { ReadState } from '../mt-read/index.ts'

/** What a #trade's chip says of its position in MetaTrader (UX-13 item 3, his Q1 = A; D-1165). */
export type LiveSign = 'live' | 'unknown' | 'none'

export interface LiveSignInput {
  /** The #trade's own columns that say whether the journal holds it open, and which position it is. */
  readonly trade: {
    readonly account_id: string
    readonly volume_lots_hundredths: number | null
    readonly mt5_ticket: string | null
    readonly mt5_position_ticket: string | null
  }
  /** The cards that settle it — `isOpenTrade`'s second half. */
  readonly settling: readonly { readonly closed_volume_lots_hundredths: number | null }[]
  /**
   * Today's status from today's OWN read (`todaysStatus`, D-1161): null on another day's page, before today's first read
   * answers, and outside a day panel.
   */
  readonly status: GuardStatus | null
  /**
   * The page's ONE freshness of that read (`MtReadScope`, GUARD-BOX-1 C5) — its `now` is injected there, on its one timer,
   * so a sign never keeps a clock of its own. Null outside a day panel.
   */
  readonly read: ReadState | null
}

/**
 * **A #trade's sign, exactly** (UX-13 item 3; the plan's §2.5) — pure:
 * - `live` — the journal holds it open (`isOpenTrade`: a ticket, not closed whole) AND today's read is fresh (the ONE bound,
 *   `STALE_AFTER_MS`) AND it is a read of this card's account AND its open tickets name the card's position;
 * - `unknown` — held open, and any of those fails: no fresh read (past 20 s, a page that woke, MetaTrader not answering, the
 *   guard off, starting, unbound or watching another account, another day's page), a status from an older server that
 *   names no tickets, a fresh read without its ticket (closed in MetaTrader, the close not synced yet — seconds), or a
 *   trade with no position ticket to match;
 * - `none` — the journal does not hold it open: closed whole, or typed (never read as open, LIVE-1).
 * "Cannot be told" is never "live": every doubt falls to `unknown`.
 */
export function liveSignOf({ trade, settling, status, read }: LiveSignInput): LiveSign {
  if (!isOpenTrade(trade, settling)) return 'none'
  if (status === null || status.state !== 'watching' || status.account_id !== trade.account_id) return 'unknown'
  // The fresh read must be this status' own read — the same instant — never another's freshness lent to it.
  if (read === null || read.shows !== 'read' || !read.fresh || read.at !== status.at) return 'unknown'
  const tickets = status.open_tickets
  const named = tickets !== undefined && trade.mt5_position_ticket !== null && tickets.includes(trade.mt5_position_ticket)
  return named ? 'live' : 'unknown'
}
