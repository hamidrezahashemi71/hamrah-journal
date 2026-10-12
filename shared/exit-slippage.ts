import { definitionFor } from './instrument-definition.ts'
import type { Card } from './schemas/card.ts'

/**
 * **Slippage: the price an exit was filled at, against the level it was meant to fill at** (EXIT-PRICE part 1,
 * D-462). Pure, derived on every read, and stored nowhere — the three facts it is made of are stored, and a figure
 * kept beside them would be a second truth to keep in step.
 *
 * It exists only when MetaTrader says the exit **was** the stop or the target (`exit_reason`, the deal's own reason).
 * A hand close near the stop is not slippage, and nothing here guesses one from how close two prices are.
 *
 * ## Which level
 *
 * The `#trade`'s stop and target **at close** — `DEAL_SL` / `DEAL_TP` of its last closing deal, from the recorder
 * (0017). A stop or a target fill closes whatever is left of the position, so the exit it explains *is* the last
 * close and that pair is its own; a stop filled in several deals compares each against the same level (owner's
 * ruling, 2026-10-12). No recorder line for the trade means no level and so no figure: the stop when set never
 * stands in, because a stop moved since would make the difference a fiction.
 *
 * ## The sign: negative is worse for him
 *
 *   long:  exit − level      short: level − exit
 *
 * A long stopped at 4160.48 against a stop of 4160.73 is −0.25: filled 0.25 below where it should have been.
 * The same rule serves the target — a long filled above its target is positive, better than asked.
 *
 * ## It is a price difference, not money
 *
 * An integer in the result's own `exit_price_scale`. It never enters the balance, P/L or R, and this is the one file
 * that computes anything from the at-close pair (`shown-only-stops.test.ts` names it, and names what it is not).
 */

export type ExitLevel = 'STOP' | 'TARGET'

export interface ExitSlippage {
  /** Which level the exit is measured against — the reason MetaTrader gave. */
  readonly against: ExitLevel
  /** Signed, in the result's `exit_price_scale`. Negative is worse for him; zero is a fill exactly at the level. */
  readonly scaled: number
}

export type ExitOfResult = Pick<Card, 'exit_price_scaled' | 'exit_price_scale' | 'exit_reason'>
export type LevelsOfTrade = Pick<Card, 'direction' | 'close_stop_scaled' | 'close_target_scaled'>

/** The slippage of each settling card that has one, keyed by that card's id. A card with none has no key. */
export type ExitSlippages = Readonly<Record<string, ExitSlippage>>

/**
 * **Every slippage a read can show, in one pass** — what the day read sends beside its cards (`day-attachments.ts`).
 * Names no kind: a card that settles another is found by its link, and the card it settles by its id.
 *
 * @param settling cards that may settle one of `settled` — on whatever day each is filed.
 * @param settled the cards they settle, with the symbol whose scale their at-close pair is in.
 */
export function exitSlippages(
  settling: readonly (ExitOfResult & Pick<Card, 'id' | 'settles_card_id'>)[],
  settled: readonly (LevelsOfTrade & Pick<Card, 'id' | 'symbol'>)[],
  instruments: readonly { readonly symbol: string; readonly price_scale: number }[],
): ExitSlippages {
  const found: Record<string, ExitSlippage> = {}
  for (const card of settling) {
    const trade = settled.find((one) => one.id === card.settles_card_id)
    const scale = definitionFor(instruments, trade?.symbol)?.price_scale
    const slippage = exitSlippage(card, trade, scale)
    if (slippage !== null) found[card.id] = slippage
  }
  return found
}

/**
 * @param trade the `#trade` the result settles, or undefined when it settles none (a result written without its trade).
 * @param tradeScale the `price_scale` of that trade's instrument — the scale its at-close pair is in.
 */
export function exitSlippage(result: ExitOfResult, trade: LevelsOfTrade | undefined, tradeScale: number | undefined): ExitSlippage | null {
  const { exit_price_scaled: exit, exit_reason: reason } = result
  if (exit === null || trade === undefined || trade.direction === null) return null
  if (reason !== 'STOP' && reason !== 'TARGET') return null

  // Two integers at different scales are not comparable, and converting one would be a guess about the other.
  if (tradeScale === undefined || tradeScale !== result.exit_price_scale) return null

  const level = reason === 'STOP' ? trade.close_stop_scaled : trade.close_target_scaled
  if (level === null) return null

  const scaled = trade.direction === 'LONG' ? exit - level : level - exit
  return { against: reason, scaled }
}
