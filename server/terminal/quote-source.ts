import { BrokerQuoteSchema, type BrokerQuote } from '../../shared/quote.ts'

/**
 * **The connector's `GET /quote`, as the calculator's Bid/Ask line reads it** (PLAN-1 item 5) — an outbound adapter
 * beside `connector.ts`, `live-source.ts` and `bars-source.ts`, kept apart for their reason: every `TerminalSource`
 * fake stays as it is.
 *
 * GET only and bounded. **Every way of not getting a quote is a named state, and each of them shows nothing**: no
 * connector, no terminal, a connector from before this route existed (404 — so the journal and the connector may be
 * restarted in either order), a price the connector refused to convert, or an answer of another shape. A quote is a
 * convenience beside a box; none of these is an error on screen.
 */
export type QuoteReading =
  | { readonly state: 'present'; readonly quote: BrokerQuote }
  | { readonly state: 'absent'; readonly reason: 'connector' | 'terminal' | 'route' }
  | { readonly state: 'unreadable'; readonly detail: string }

export interface QuoteSource {
  /** The last quote of `symbol`, as the terminal holds it now. */
  readQuote(symbol: string, signal?: AbortSignal): Promise<QuoteReading>
}

/** Shorter than the snapshot's bound: a quote that takes longer than this to arrive is not one to size against. */
const QUOTE_TIMEOUT_MS = 2_000

/** The source that never reads: what every caller is given when no connector was wired in — the tests, mostly. */
export const NO_QUOTES: QuoteSource = { readQuote: () => Promise.resolve({ state: 'absent', reason: 'connector' }) }

export function createQuoteSource(baseUrl: string, fetchImpl: typeof fetch = fetch, timeoutMs: number = QUOTE_TIMEOUT_MS): QuoteSource {
  const url = baseUrl.replace(/\/+$/, '')
  return {
    async readQuote(symbol, outer) {
      const signal = outer === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)])
      let response: Response
      try {
        response = await fetchImpl(`${url}/quote?${new URLSearchParams({ name: symbol }).toString()}`, { method: 'GET', signal, redirect: 'error' })
      } catch (cause: unknown) {
        if (outer?.aborted === true) throw cause
        return { state: 'absent', reason: 'connector' }
      }
      if (response.status === 503) return { state: 'absent', reason: 'terminal' }
      if (response.status === 404) return { state: 'absent', reason: 'route' }
      if (!response.ok) return { state: 'unreadable', detail: `the connector answered ${String(response.status)}` }

      let body: unknown
      try {
        body = await response.json()
      } catch {
        return { state: 'unreadable', detail: 'the connector did not answer with JSON' }
      }
      const parsed = BrokerQuoteSchema.safeParse(body)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        return { state: 'unreadable', detail: `${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'not a quote'}` }
      }
      // The answer must be about the symbol asked about (`terminal.ts`'s rule, D-264): another symbol's price is not this one's.
      if (parsed.data.symbol !== symbol) return { state: 'unreadable', detail: `asked about ${symbol} and the connector answered about ${parsed.data.symbol}` }
      return { state: 'present', quote: parsed.data }
    },
  }
}
