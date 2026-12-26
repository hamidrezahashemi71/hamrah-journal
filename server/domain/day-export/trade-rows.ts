import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { DayFacts } from '../../../shared/schemas/day-review.ts'
import { tradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import type { DayReviewInput } from '../day-review/input.ts'
import type { CsvTrade } from './csv.ts'

/** A trade of the day as the facts and the cards give it — everything of `trades.csv`'s row but his tags, edit count and its order's half. */
export type DayTradeRow = Omit<CsvTrade, 'tags' | 'revisions' | 'orderPart'>

/**
 * **The day's trades, one row per position, from its facts** (AI export, D-542; lifted out of `readDayExport` whole by
 * SCAN-1, D-1191) — pure. Each figure is the one the review's facts hold (`TradeFactV4`) beside the card it is of; the
 * price scale from the account's own definition; closed when the last result settling it was filed; its plan's entry type
 * through the link (GREEN-3, D-688); its entry stamps as the card shows them (GREEN-1, D-659); whether its play was named
 * after the close (SETUP-BULK-1, D-1187) — handed in, a read of the cards' history.
 *
 * **Never his words beyond the card itself:** his tags and the count of his edits are the day export's own reads, added by
 * `readDayExport` — so a reader of the day's trades that must not hold them never reads them.
 */
export function dayTradeRows(input: DayReviewInput, facts: DayFacts, namedAfterClose: ReadonlySet<string>): DayTradeRow[] {
  const stamps = Object.fromEntries(tradeStamps(input.stamps))
  return facts.trades.rows.flatMap((fact) => {
    const card = input.cards.find((one) => one.id === fact.card_id)
    if (card === undefined) return []
    const results = input.settling.filter((one) => one.settles_card_id === card.id)
    const closedAt = results.at(-1)?.occurred_at ?? null
    const plan = input.linkedPlans.find((one) => one.id === card.from_plan_card_id)
    const entryType = plan?.entry_type ?? null
    const priceScale = definitionFor(input.instruments, card.symbol)?.price_scale ?? null
    return [{ fact, card, priceScale, closedAt, stamps: stamps[card.id] ?? null, entryType, results, namedAfterClose: namedAfterClose.has(card.id), planParts: plan ?? null }]
  })
}
