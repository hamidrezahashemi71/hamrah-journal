import { quoteAnswer, type PresentQuote } from '../../shared/quote.ts'
import type { Db } from '../db/connection.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { QuoteSource } from './quote-source.ts'

/**
 * **MetaTrader's quote of one symbol, used only as the calculator uses it** (`quoteAnswer`): this account's login, its
 * own definition at the scale the terminal quotes, a measured broker clock, at most ten seconds old — else null, and
 * nothing is judged by it. Shared by R24's price alerts (5L-D) and SIG-A's 1R (D-860), so the two read one quote alike.
 */
export async function readJudgedQuote(db: Db, quotes: QuoteSource, input: {
  readonly accountId: string
  readonly login: number
  readonly symbol: string
  readonly brokerOffsetMinutes: number
  readonly now: Date
  readonly at: string
}): Promise<PresentQuote | null> {
  const definition = getInstrument(db, input.accountId, input.symbol)
  if (definition === null) return null
  const reading = await quotes.readQuote(input.symbol)
  if (reading.state !== 'present') return null
  const answer = quoteAnswer({
    quote: reading.quote, accountLogin: input.login, definitionScale: definition.price_scale, brokerOffsetMinutes: input.brokerOffsetMinutes, now: input.now, readAt: input.at,
  })
  return answer.state === 'present' ? answer : null
}
