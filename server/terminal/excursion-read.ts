import { excursionOf, excursionWindow, type NoExcursion } from '../../shared/excursion.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import type { ExcursionFacts } from '../../shared/schemas/excursion-facts.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import type { BarsSource } from './bars-source.ts'

/**
 * **One trade's excursion, read: its deals in hand, its bars asked for, the figures or the reason there are none**
 * (EXIT-PRICE part 2, D-477). The one place the bars are asked for — the sync's pass and the owner's backfill both
 * come through here, so both make the same reading.
 *
 * It writes nothing and decides nothing about which trades to read; it is given them. The arithmetic is
 * `shared/excursion.ts`'s; this file only fetches what that asks for.
 */

/** Why a trade got no figures: the reading's own reasons, and the ones that stop it before or at the bars. */
export type ExcursionSkip =
  | NoExcursion
  | 'not-a-position' // the card has no direction or symbol to read a position by
  | 'unknown-symbol' // the journal holds no instrument for it, so no scale to hold the prices in
  | 'bars-absent' // no connector, no terminal, or a connector from before `/bars`
  | 'bars-unreadable' // the connector answered, and not with bars
  | 'reading-failed' // the reading itself threw — a figure past exact arithmetic; said, and the next trade is still read

export type ExcursionOutcome =
  | { readonly card: Card; readonly facts: ExcursionFacts }
  | { readonly card: Card; readonly facts: null; readonly reason: ExcursionSkip; readonly detail: string | null }

export interface ExcursionReadInput {
  /** The `#trade` cards to read, each holding the `DEAL:` ticket of its opening deal. */
  readonly trades: readonly Card[]
  /** Every deal in hand; each trade's position is found among them by its opening deal. */
  readonly deals: readonly Deal[]
  readonly instruments: readonly { readonly symbol: string; readonly price_scale: number }[]
}

export async function readExcursions(bars: BarsSource, input: ExcursionReadInput, signal?: AbortSignal): Promise<ExcursionOutcome[]> {
  const outcomes: ExcursionOutcome[] = []
  // One at a time: the connector serialises MetaTrader reads behind one lock anyway, and this is a handful of trades.
  for (const card of input.trades) {
    try {
      outcomes.push(await readOne(bars, card, input, signal))
    } catch (cause: unknown) {
      if (signal?.aborted === true) throw cause
      // One trade's failure is that trade's: the ones after it are still read (`data-integrity-reviewer`, N2).
      outcomes.push({ card, facts: null, reason: 'reading-failed', detail: cause instanceof Error ? cause.message : String(cause) })
    }
  }
  return outcomes
}

async function readOne(bars: BarsSource, card: Card, input: ExcursionReadInput, signal: AbortSignal | undefined): Promise<ExcursionOutcome> {
  const none = (reason: ExcursionSkip, detail: string | null = null): ExcursionOutcome => ({ card, facts: null, reason, detail })
  const { direction, symbol } = card
  if (direction === null || symbol === null) return none('not-a-position')
  const instrument = definitionFor(input.instruments, symbol)
  if (instrument === null) return none('unknown-symbol')

  const opening = input.deals.find((deal) => deal.ticket === card.mt5_ticket)
  if (opening === undefined) return none('no-opening-deal')
  // The position's deals on its own symbol: the bars are asked for under that symbol, so nothing else may be a point.
  const deals = input.deals.filter((deal) => deal.position_id === opening.position_id && deal.symbol === opening.symbol)

  const window = excursionWindow(deals)
  if (window.state === 'cannot') return none(window.reason)
  let read: { price_scale: number; bars: readonly { time: number; high_scaled: number; low_scaled: number }[] } | null = null
  if (window.state === 'bars') {
    // The deal's own symbol, not the card's: the broker's name for it is what the terminal answers to.
    const reading = await bars.readBars(opening.symbol, window.from, window.to, signal)
    if (reading.state === 'absent') return none('bars-absent', reading.reason)
    if (reading.state === 'unreadable') return none('bars-unreadable', reading.detail)
    read = reading.snapshot
  }

  const result = excursionOf({ direction, priceScale: instrument.price_scale, deals, bars: read })
  return result.ok ? { card, facts: result.facts } : none(result.reason)
}
