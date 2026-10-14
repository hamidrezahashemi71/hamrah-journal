import { entryAgainstQuote, type PresentQuote } from '../../../../../../shared/quote.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { clipboardValueOf, type CopySource } from '../../../risk/clipboardValue.ts'

/**
 * **The order strip's text** (WRAP-1 item 4b, owner 2026-10-14): a plan's four MetaTrader numbers in the order the
 * order dialog asks for them — type, volume, price, SL, TP — so they are copied, never retyped.
 *
 * - **Every number is `clipboardValueOf`'s**, the one string a copy icon puts on the clipboard (D-207): Latin digits at
 *   the instrument's scale, no separator, no unit, no direction mark. The strip adds no formatter of its own.
 * - **The type is MetaTrader's, from the quote now** (owner's ruling in plan mode): a buy fills at the Ask, so an entry
 *   below it is a Buy Limit and above it a Buy Stop; a sell fills at the Bid, above it a Sell Limit, below it a Sell
 *   Stop. At the quote, or with no fresh quote, it is the plain side — the strip never guesses which pending order he
 *   means. A plan stores no order type, and nothing here stores one.
 */
export const ORDER_TYPES = ['BUY', 'SELL', 'BUY_LIMIT', 'BUY_STOP', 'SELL_LIMIT', 'SELL_STOP'] as const
export type OrderType = (typeof ORDER_TYPES)[number]

/** MetaTrader's own names, Latin in both languages — as `Bid` and `Ask` are (§58). */
export const ORDER_NAMES: Record<OrderType, string> = {
  BUY: 'Buy', SELL: 'Sell', BUY_LIMIT: 'Buy Limit', BUY_STOP: 'Buy Stop', SELL_LIMIT: 'Sell Limit', SELL_STOP: 'Sell Stop',
}

export type StripSource = CopySource & { readonly direction: 'LONG' | 'SHORT' | null }

export function orderTypeOf(direction: 'LONG' | 'SHORT' | null, entryScaled: number | null, quote: Pick<PresentQuote, 'bid_scaled' | 'ask_scaled'> | null): OrderType {
  const side = direction === 'SHORT' ? 'SHORT' : 'LONG'
  const plain: OrderType = side === 'LONG' ? 'BUY' : 'SELL'
  if (quote === null || entryScaled === null) return plain
  const away = entryAgainstQuote(side, entryScaled, quote).difference_scaled
  if (away === 0) return plain
  if (side === 'LONG') return away < 0 ? 'BUY_LIMIT' : 'BUY_STOP'
  return away > 0 ? 'SELL_LIMIT' : 'SELL_STOP'
}

export type StripPart = 'type' | 'volume' | 'entry' | 'stop' | 'target'

export interface StripPiece {
  readonly part: StripPart
  /** MetaTrader's box name, shown before the number and never copied with it. */
  readonly prefix: 'SL' | 'TP' | null
  /** Exactly what a press on the piece copies. */
  readonly value: string
}

type Instr = Pick<Instrument, 'price_scale'>

const FIGURES = [
  { part: 'volume', prefix: null },
  { part: 'entry', prefix: null },
  { part: 'stop', prefix: 'SL' },
  { part: 'target', prefix: 'TP' },
] as const

/** The pieces on screen: the type, then each figure the plan has, SL before TP for a buy and a sell alike. */
export function stripPieces(card: StripSource, instrument: Instr, type: OrderType): StripPiece[] {
  const figures = FIGURES.flatMap(({ part, prefix }): StripPiece[] => {
    const value = clipboardValueOf(part, card, instrument)
    return value === null ? [] : [{ part, prefix, value }]
  })
  return [{ part: 'type', prefix: null, value: ORDER_NAMES[type] }, ...figures]
}

/** «کپی همه»: one tab-separated line of bare values. A missing figure keeps its column, empty. */
export function stripLine(card: StripSource, instrument: Instr, type: OrderType): string {
  return [ORDER_NAMES[type], ...FIGURES.map(({ part }) => clipboardValueOf(part, card, instrument) ?? '')].join('\t')
}
