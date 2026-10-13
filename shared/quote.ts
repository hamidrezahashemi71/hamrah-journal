import { z } from 'zod'

import { brokerNowUnix } from './broker-day.ts'
import { BrokerSymbolSchema } from './schemas/deal.ts'
import { PriceScaleSchema } from './schemas/instrument.ts'
import { IsoInstantSchema, ScaledPriceSchema } from './schemas/primitives.ts'

/**
 * **MetaTrader's Bid and Ask beside a price he typed** (PLAN-1 item 5, owner's ruling 2026-10-13). Pure.
 *
 * He reads his levels off TradingView and trades them in MetaTrader, and the two do not quote the same price — on
 * FeneFX's three-decimal gold by a visible margin. The calculator therefore shows the terminal's own Bid and Ask and
 * how far his entry is from the side that will fill it, **before** the calculation becomes a plan.
 *
 * ## The rule this is built under (ADDENDUM_live_quotes.md §3, §5)
 *
 * > A live quote may be an input to a form. It is never a stored fact, and never an input to a derived journal value.
 *
 * So a quote is shown, and may start the calculator's entry box (D-537) — text in a box he sees and can change, as
 * if he had typed it. The quote itself is in no card, no draft and no figure the journal derives on its own. And the
 * expensive failure is **a stale quote shown as live** — he sizes a position off a number that is no longer true. So:
 *
 * - **every quote carries how old it is**, measured from the quote's OWN time (`symbol_info`'s `time`, on the broker's
 *   clock), never from when it was read: on a closed market the prices stand for hours and a read is always "now";
 * - **past ten seconds it is not shown at all** — gone, not greyed. Gone is unambiguous;
 * - with no measured broker clock for the account there is no age, and so no quote. Nothing is guessed.
 *
 * No switch turns it off (the addendum's §4 asks for one for live P/L, a figure that moves while a position is open;
 * this is a figure beside a box he is typing in, and is only on screen while the calculator is).
 */

/** What the connector's `GET /quote` answers — strictly: nothing else of a symbol is read here. */
export const BrokerQuoteSchema = z.strictObject({
  symbol: BrokerSymbolSchema,
  price_scale: PriceScaleSchema,
  /** Null when MetaTrader has no price for that side. */
  bid_scaled: ScaledPriceSchema.nullable(),
  ask_scaled: ScaledPriceSchema.nullable(),
  /** When the quote is from: whole seconds on the BROKER's clock, as MetaTrader encodes it. */
  quote_time: z.int().positive(),
  account_login: z.int().positive(),
  server: z.string().min(1),
})
export type BrokerQuote = z.infer<typeof BrokerQuoteSchema>

/** A quote older than this is not shown. Ten seconds: two of the calculator's own reads, and no longer. */
export const QUOTE_MAX_AGE_SECONDS = 10

/**
 * How far behind the journal's own clock a quote's time may seem to be AHEAD of it and still be "now": the quote is
 * stamped to the whole second and the offset is measured from one, so a fresh quote can read a second or two early.
 * Further ahead than this, the clock the age would be measured on is not the broker's, and no age is claimed.
 */
const CLOCK_SLACK_SECONDS = 3

/** Why there is no quote to show. Each is absence, said in a word — never a price with a guess beside it. */
export const QUOTE_ABSENCES = [
  'connector', 'terminal', 'route', 'unreadable', 'other-account', 'undefined-symbol', 'scale', 'no-price', 'no-clock', 'stale',
] as const
export type QuoteAbsence = (typeof QUOTE_ABSENCES)[number]

export const QuoteAnswerSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('present'),
    symbol: BrokerSymbolSchema,
    price_scale: PriceScaleSchema,
    bid_scaled: ScaledPriceSchema,
    ask_scaled: ScaledPriceSchema,
    /** The quote's own age when it was read, in whole seconds. */
    age_seconds: z.int().nonnegative(),
    /** When the journal read it — what the page counts on from, so a read that stops ages the quote off the screen. */
    read_at: IsoInstantSchema,
  }),
  z.strictObject({ state: z.literal('absent'), reason: z.enum(QUOTE_ABSENCES) }),
])
export type QuoteAnswer = z.infer<typeof QuoteAnswerSchema>
export type PresentQuote = Extract<QuoteAnswer, { state: 'present' }>

/**
 * **A quote the connector read, judged against the account it is for.** Present only when every one of these holds:
 * the terminal is on this account's own login; the account defines the symbol, at the scale the terminal quotes it
 * (a definition at another scale would print the same integers as a different price — INSTR-1); both sides have a
 * price; the broker's clock is measured; and the quote is at most ten seconds old on it.
 */
export function quoteAnswer({ quote, accountLogin, definitionScale, brokerOffsetMinutes, now, readAt }: {
  quote: BrokerQuote
  /** The MetaTrader login the journal account is linked to, or null when it is linked to none. */
  accountLogin: number | null
  /** The price scale of the account's own definition of the symbol, or null when it defines none. */
  definitionScale: number | null
  /** The broker's offset from UTC as last measured for this login, or null when it never was. */
  brokerOffsetMinutes: number | null
  now: Date
  readAt: string
}): QuoteAnswer {
  const absent = (reason: QuoteAbsence): QuoteAnswer => ({ state: 'absent', reason })
  if (accountLogin === null || quote.account_login !== accountLogin) return absent('other-account')
  if (definitionScale === null) return absent('undefined-symbol')
  if (definitionScale !== quote.price_scale) return absent('scale')
  if (quote.bid_scaled === null || quote.ask_scaled === null) return absent('no-price')
  if (brokerOffsetMinutes === null) return absent('no-clock')

  const age = brokerNowUnix(now, brokerOffsetMinutes) - quote.quote_time
  if (age < -CLOCK_SLACK_SECONDS) return absent('no-clock')
  if (age > QUOTE_MAX_AGE_SECONDS) return absent('stale')
  return {
    state: 'present', symbol: quote.symbol, price_scale: quote.price_scale, bid_scaled: quote.bid_scaled, ask_scaled: quote.ask_scaled,
    age_seconds: Math.max(0, age), read_at: readAt,
  }
}

/**
 * **How old a quote is NOW, on the page** — its age when it was read, plus the time since. `null` once that passes ten
 * seconds: the page then shows nothing, which is what makes a connection that dropped — or a tab left open — unable
 * to leave a price standing (ADDENDUM §5). A clock that ran backwards since the read is no age either.
 */
export function quoteAgeNow(quote: Pick<PresentQuote, 'age_seconds' | 'read_at'>, nowMs: number): number | null {
  const sinceRead = Math.floor((nowMs - Date.parse(quote.read_at)) / 1000)
  if (!Number.isFinite(sinceRead) || sinceRead < 0) return null
  const age = quote.age_seconds + sinceRead
  return age > QUOTE_MAX_AGE_SECONDS ? null : age
}

/**
 * **His entry against the side that fills it**: a buy is filled at the Ask, a sell at the Bid. The difference is in
 * the symbol's own integers — `entry − side` — so its sign says which way: above, below, or at the quote. Never
 * rounded, never converted to money: it is a distance between two prices and is shown as one.
 */
export function entryAgainstQuote(direction: 'LONG' | 'SHORT', entryScaled: number, quote: Pick<PresentQuote, 'bid_scaled' | 'ask_scaled'>): {
  readonly side: 'ASK' | 'BID'
  readonly difference_scaled: number
} {
  const side = direction === 'LONG' ? 'ASK' : 'BID'
  return { side, difference_scaled: entryScaled - (side === 'ASK' ? quote.ask_scaled : quote.bid_scaled) }
}
