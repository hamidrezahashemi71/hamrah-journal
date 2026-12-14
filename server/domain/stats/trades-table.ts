import { plannedRrHundredths } from '../../../shared/risk.ts'
import type { TradeLine } from '../../../shared/schemas/stats-layout.ts'
import type { ClosedTrade } from './cells.ts'

const ADHERENCES = ['YES', 'PARTLY', 'NO'] as const
const DIRECTIONS = ['LONG', 'SHORT'] as const

/**
 * **The trade table** (STATS-1C B4, D-987) — new on «آمار»: the range's closed trades, newest first, each with its own
 * money and R, his «طبق پلن» answer (`plan_adherence`; unanswered is null, never «نه»), and the R:R its own entry, stop
 * and target planned — `plannedRrHundredths`, the card's R:R line's own function, so the table says what the card says.
 * A planned ratio of two distances, not a result in R: no money beside it, as on the card. Widened for both pages by
 * UX-10B (D-1018): the symbol, the side, the three prices as the dataset spells them, and what the broker charged. A play
 * put on a trade after its close is said beside it (D-1188).
 */
export function tradesTableOf(ordered: readonly ClosedTrade[]): TradeLine[] {
  return [...ordered].reverse().map((trade) => ({
    card_id: trade.card_id,
    journal_day: trade.journal_day,
    occurred_at: trade.occurred_at,
    setup: trade.setup,
    figure: { net_minor: trade.figure.net_minor, r_hundredths: trade.figure.r_hundredths, r_n: trade.figure.r_hundredths === null ? 0 : 1 },
    plan_adherence: ADHERENCES.find((answer) => answer === trade.plan_adherence) ?? null,
    rr_hundredths: trade.prices === null ? null : plannedRrHundredths(...trade.prices),
    symbol: trade.symbol,
    direction: DIRECTIONS.find((side) => side === trade.direction) ?? null,
    entry: trade.entry,
    stop: trade.stop,
    target: trade.target,
    swap_minor: trade.swap_minor,
    commission_minor: trade.commission_minor,
    closed_day: trade.closed_day,
    setup_named_after_close: trade.setup_named_after_close === true,
  }))
}
