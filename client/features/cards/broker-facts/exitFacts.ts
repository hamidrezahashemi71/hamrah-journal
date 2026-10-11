import { createContext, useContext } from 'react'

import type { ExitSlippage, ExitSlippages } from '../../../../shared/exit-slippage.ts'
import { formatScaled } from '../../../../shared/price.ts'
import type { Card } from '../../../../shared/schemas/card.ts'

/**
 * **What a closing deal was filled at, and how far that was from the stop or the target** (EXIT-PRICE part 1,
 * D-462) — the text of both, and where the second comes from.
 *
 * The price is the card's own, at the scale stored beside it: a `#result` has no symbol to look one up by. The
 * slippage is not on the card at all. The day read derives it (`exit_slippage`, keyed by the settling card's id) from
 * the trade the card settles, which may be filed on another day — so it arrives by context, like `settlements`, for
 * the result's own card and for the trade's outcome line alike.
 */
export type ExitPrice = Pick<Card, 'exit_price_scaled' | 'exit_price_scale'>

/** Hoisted, so "nothing read yet" — and an older server that sends none — is one object. */
export const NO_SLIPPAGE: ExitSlippages = {}

export const ExitSlippagesContext = createContext<ExitSlippages>(NO_SLIPPAGE)

/** This card's slippage, or null: not a stop or target fill, no stop at close seen, or the day not read. */
export function useExitSlippage(cardId: string): ExitSlippage | null {
  return useContext(ExitSlippagesContext)[cardId] ?? null
}

/** `4160.98`, at the card's own scale. Null when the card holds no exit price — absent is absent, never a zero. */
export function exitPriceText(card: Partial<ExitPrice> | undefined): string | null {
  const price = card?.exit_price_scaled
  const scale = card?.exit_price_scale
  if (price === null || price === undefined || scale === null || scale === undefined) return null
  return formatScaled(price, scale)
}

/**
 * `−0.25`, `+0.10`, `0.00` — a price difference in the instrument's own units, signed so that negative is worse for
 * him. A real minus sign, as the R multiple uses, and no sign at all on a fill exactly at the level.
 */
export function slippageText(slippage: ExitSlippage, scale: number): string {
  const { scaled } = slippage
  return `${scaled < 0 ? '−' : scaled > 0 ? '+' : ''}${formatScaled(Math.abs(scaled), scale)}`
}
