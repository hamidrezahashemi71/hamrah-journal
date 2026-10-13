import { definitionFor } from '../../../shared/instrument-definition.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { PresentQuote } from '../../../shared/quote.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import type { Direction } from '../cards/risk/types.ts'
import { soleSymbol } from '../cards/risk/symbol.ts'

/**
 * **The calculator's entry, started from MetaTrader's own quote** (owner's instruction, 2026-10-13, D-537). Pure.
 *
 * `ADDENDUM_live_quotes.md` §3: "a live quote may be an input to a form". This is that, and no more — the quote
 * becomes text in a box he can see and change, exactly as if he had typed it; what a plan then stores is the box.
 * The quote itself is still stored nowhere and is an input to no figure the journal derives on its own.
 */

/** MetaTrader's own names for the two sides — Latin in both languages, like a symbol or a rule's id (D-159). */
export const SIDE_NAME = { BID: 'Bid', ASK: 'Ask' } as const
export type QuoteSide = keyof typeof SIDE_NAME

/** The side that fills an entry: a buy is filled at the Ask, a sell at the Bid — `entryAgainstQuote`'s own rule. */
export function fillingSide(direction: Direction): QuoteSide {
  return direction === 'LONG' ? 'ASK' : 'BID'
}

/**
 * One side of the quote as the entry box's text, at the quote's own scale — which the route has already proved is
 * the account's definition's (`quoteAnswer`), so the box parses it back to the same integer at two decimals or three.
 */
export function quoteText(side: QuoteSide, quote: PresentQuote): string {
  return formatScaled(side === 'ASK' ? quote.ask_scaled : quote.bid_scaled, quote.price_scale)
}

/** What the entry is filled with for this direction — null when there is no fresh quote, and then nothing is filled. */
export function quoteEntryText(direction: Direction, quote: PresentQuote | null): string | null {
  return quote === null ? null : quoteText(fillingSide(direction), quote)
}

/**
 * **The symbol the calculator opens on.** The account's only one (D-273) — or, with several, the one he used here
 * last (his instruction of 2026-10-13, amending D-305 for the calculator alone: a card's form still opens on none).
 * A remembered symbol the account no longer defines is nothing: `definitionFor` answers for this account's rows only.
 */
export function openingSymbol(instruments: readonly Instrument[], lastUsed: string | null): string | null {
  return soleSymbol(instruments) ?? definitionFor(instruments, lastUsed)?.symbol ?? null
}

/**
 * Where "last used" lives: `localStorage`, per account, beside the last account (`landing.ts`) and for its reasons —
 * a UI preference, not journal data. Every access is wrapped: touching `window.localStorage` throws in a private window.
 */
export const lastSymbolKey = (accountId: string): string => `hamrah.calculator.lastSymbol:${accountId}`

export function readLastSymbol(storage: () => ReadableStorage, accountId: string | undefined): string | null {
  if (accountId === undefined) return null
  try {
    const stored = storage().getItem(lastSymbolKey(accountId))
    return stored === null || stored === '' ? null : stored
  } catch {
    return null
  }
}

/** Silent when the browser refuses: losing it costs one pick, never data. */
export function writeLastSymbol(storage: () => WritableStorage, accountId: string | undefined, symbol: string): void {
  if (accountId === undefined) return
  try {
    storage().setItem(lastSymbolKey(accountId), symbol)
  } catch {
    // A private window or blocked site data: the calculator opens on no symbol, as before.
  }
}
