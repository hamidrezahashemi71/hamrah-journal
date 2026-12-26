import { brokerStampIso, brokerUnixOfStamp } from '../../shared/broker-clock.ts'
import type { ClosedTrade } from '../../shared/live-guard/day-stop.ts'
import type { InstrumentSpec } from '../../shared/risk.ts'
import { tradeOutcome } from '../../shared/trade-outcome.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'
import { listSettlingCards } from './settling-cards.ts'

/**
 * **The trades of an account that closed since a broker time, each whole** (SIZE-CEIL-1, D-1253; SCAN-2_PLAN rev B §C3) — what
 * a new plan's ceiling counts the day's losses and the week's R from: its symbol and side, its last close, its net and its R,
 * as its own card says them (`tradeOutcome`).
 *
 * - **Live cards alone, on both sides of the link**, as the script reads them: a trade he deleted is not counted, though its
 *   live result still is in the balance.
 * - **Only what the journal holds**: a closed trade it has not recorded yet (automatic recording off, a look that failed) is in
 *   MetaTrader's day figure and not here — `closesWithCard` says which of the day's closes are.
 * - The time is the broker's own stamp of the latest settling card that has one. A close he typed by hand has none and dates
 *   nothing, as the chat's script reads it.
 * - A trade closed in part is here once anything of it closed. What is still open is a position's, read from MetaTrader.
 * - Names no kind: which cards settle which is the column's fact (0014).
 */
export function listClosedTradesSince(db: Db, accountId: string, fromBrokerUnix: number, instruments: ReadonlyMap<string, InstrumentSpec>): ClosedTrade[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS} FROM cards
        WHERE account_id = @accountId AND ${visible('live')}
          AND id IN (SELECT result.settles_card_id FROM cards AS result
                      WHERE result.account_id = @accountId AND result.settles_card_id IS NOT NULL AND result.mt5_broker_time >= @from AND ${visible('live', 'result')}) ${ORDER}`,
    )
    .all({ accountId, from: brokerStampIso(fromBrokerUnix) })
  const trades = rows.map((row) => cardOfRow(row))
  const settling = listSettlingCards(db, accountId, trades.map((trade) => trade.id))
  return trades.flatMap((trade) => {
    const mine = settling.filter((card) => card.settles_card_id === trade.id)
    const stamps = mine.flatMap((card) => (card.mt5_broker_time === null ? [] : [brokerUnixOfStamp(card.mt5_broker_time)]))
    if (trade.symbol === null || trade.direction === null || stamps.length === 0) return []
    const outcome = tradeOutcome(trade, mine, instruments.get(trade.symbol))
    if (outcome.state === 'open') return []
    return [{ symbol: trade.symbol, direction: trade.direction, closed_broker_unix: Math.max(...stamps), net_minor: outcome.net_minor, r_hundredths: outcome.r_hundredths }]
  })
}

/**
 * **Which of these closing deals a card holds** (SIZE-CEIL-1; the owner's ruling of 2026-12-26 on FOUND 4) — by the deal's own
 * ticket, on a live card that settles a live one: the very cards the read above counts. A trade or a result in the bin holds
 * nothing here, so its close is «not known», never a day without that loss.
 */
export function closesWithCard(db: Db, accountId: string, tickets: readonly string[]): ReadonlySet<string> {
  if (tickets.length === 0) return new Set()
  const rows = db
    .prepare(
      `SELECT result.mt5_ticket FROM cards AS result JOIN cards AS trade ON trade.id = result.settles_card_id
        WHERE result.account_id = ? AND result.mt5_ticket IN (${tickets.map(() => '?').join(', ')}) AND ${visible('live', 'result')} AND ${visible('live', 'trade')}`,
    )
    .all(accountId, ...tickets) as { mt5_ticket: string }[]
  return new Set(rows.map((row) => row.mt5_ticket))
}
