import { useEffect, useState } from 'react'

import { quoteAgeNow, type PresentQuote, type QuoteAnswer } from '../../../shared/quote.ts'
import { useResource } from '../../app/useResource.ts'
import { readQuote } from './quoteApi.ts'

/** How often the quote is re-read while the calculator is open — the live guard's own beat (`useAlerts`). */
export const QUOTE_REFRESH_MS = 5000

/**
 * **MetaTrader's quote for the symbol picked in the calculator, while it is fresh** (PLAN-1 item 5).
 *
 * The second read in the client that repeats on its own, and as narrow as the first: only while the calculator is
 * open with a symbol picked, only while the tab is visible, and never for a write — the route has none.
 *
 * **What is returned is a quote that may be shown now, or null.** The age is counted on from the read every second
 * (`quoteAgeNow`), so a read that stops — the connector gone, the journal's server gone, the laptop asleep — takes the
 * price off the screen ten seconds later rather than leaving it standing (ADDENDUM_live_quotes.md §5). A failed read
 * keeps what the last one answered, and that too ages out; nothing here ever shows a price it cannot date.
 */
export function useQuote(accountId: string | undefined, symbol: string | null): { quote: PresentQuote; ageSeconds: number } | null {
  const answer = useResource<QuoteAnswer | null>(
    (signal) => (accountId === undefined || symbol === null ? Promise.resolve(null) : readQuote(accountId, symbol, signal)),
    [accountId ?? null, symbol],
  )
  const { reload } = answer
  const asking = accountId !== undefined && symbol !== null
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!asking) return
    const reads = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload()
    }, QUOTE_REFRESH_MS)
    const clock = window.setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => {
      window.clearInterval(reads)
      window.clearInterval(clock)
    }
  }, [asking, reload])

  const quote = answer.data
  // The answer on screen must be about the symbol on screen: a symbol changed a moment ago still holds the last one's.
  if (!asking || quote === null || quote.state !== 'present' || quote.symbol !== symbol) return null
  // `Math.max`: the read can land after the last tick of the one-second clock, and "now" is never before the read.
  const ageSeconds = quoteAgeNow(quote, Math.max(nowMs, Date.parse(quote.read_at)))
  return ageSeconds === null ? null : { quote, ageSeconds }
}
