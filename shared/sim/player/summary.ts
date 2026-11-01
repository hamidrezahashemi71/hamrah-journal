import type { InstrumentSpec } from '../../risk.ts'
import type { Card } from '../../schemas/card.ts'
import { tradeOutcome } from '../../trade-outcome.ts'

/**
 * **The mechanical player's day, as one quiet line beside his** (SIM-4, the brief's item 5): the twin's trades of the
 * day, their net and their R — **dollars first, R after** (RESEARCH_RULES R5: no R without its money beside it). Pure:
 * each trade priced by `tradeOutcome`, the one function his own trades are priced by. A trade still open counts in
 * `trades` and in neither sum; an R that cannot be said (no stop, nothing to divide by) makes the day's R unknown,
 * never a zero.
 */
export interface PlayerDay {
  readonly trades: number
  readonly closed: number
  readonly net_minor: number
  readonly r_hundredths: number | null
}

export function playerDayOf(trades: readonly Card[], settling: readonly Card[], instrumentOf: (symbol: string | null) => InstrumentSpec | undefined): PlayerDay {
  let closed = 0
  let net = 0
  let r: number | null = 0
  for (const trade of trades) {
    const outcome = tradeOutcome(trade, settling.filter((card) => card.settles_card_id === trade.id), instrumentOf(trade.symbol))
    if (outcome.state === 'open') continue
    closed += 1
    net += outcome.net_minor
    r = r === null || outcome.r_hundredths === null ? null : r + outcome.r_hundredths
  }
  return { trades: trades.length, closed, net_minor: net, r_hundredths: closed === 0 ? null : r }
}
