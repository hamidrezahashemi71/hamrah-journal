import { z } from 'zod'

import { BrokerSymbolSchema } from '../../shared/schemas/deal.ts'
import { ExcursionTimeframeSchema } from '../../shared/schemas/excursion-facts.ts'
import { PriceScaleSchema } from '../../shared/schemas/instrument.ts'
import { ScaledPriceSchema } from '../../shared/schemas/primitives.ts'

/**
 * **The connector's `GET /bars`, as the excursion reads it** (EXIT-PRICE part 2, D-474, D-477) — an outbound adapter
 * beside `connector.ts` and `live-source.ts`, kept apart so every `TerminalSource` fake stays as it is.
 *
 * GET only and bounded. **Every way of not getting bars is a named state**, and each of them leaves the trade's
 * figures blank for a later read: no connector, no terminal, a connector from before this route existed (404 — which
 * is why the server and the connector may be restarted in either order), or an answer of another shape.
 *
 * The answer's shape is held strictly, schema and all, in this one file: nothing else reads a bar.
 */
const BarSchema = z.strictObject({
  /** The bar's opening minute, whole seconds on the BROKER's clock — the clock a deal's stamp is on. */
  time: z.int().positive(),
  high_scaled: ScaledPriceSchema,
  low_scaled: ScaledPriceSchema,
})

export const BarsSnapshotSchema = z.strictObject({
  symbol: BrokerSymbolSchema,
  timeframe: ExcursionTimeframeSchema,
  price_scale: PriceScaleSchema,
  bars: z.array(BarSchema),
})
export type BarsSnapshot = z.infer<typeof BarsSnapshotSchema>

export type BarsReading =
  | { readonly state: 'present'; readonly snapshot: BarsSnapshot }
  | { readonly state: 'absent'; readonly reason: 'connector' | 'terminal' | 'route' }
  | { readonly state: 'unreadable'; readonly detail: string }

export interface BarsSource {
  /** The M1 bars of `symbol` whose opening minute lies in `[unixFrom, unixTo]`, broker clock, both inclusive. */
  readBars(symbol: string, unixFrom: number, unixTo: number, signal?: AbortSignal): Promise<BarsReading>
}

/** A trade held for weeks is tens of thousands of bars to convert; a read slower than this is left for the next look. */
const BARS_TIMEOUT_MS = 10_000

/** The source that never reads: what every caller is given when no connector was wired in — the tests, mostly. */
export const NO_BARS: BarsSource = { readBars: () => Promise.resolve({ state: 'absent', reason: 'connector' }) }

export function createBarsSource(baseUrl: string, fetchImpl: typeof fetch = fetch, timeoutMs: number = BARS_TIMEOUT_MS): BarsSource {
  const url = baseUrl.replace(/\/+$/, '')
  return {
    async readBars(symbol, unixFrom, unixTo, outer) {
      const signal = outer === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)])
      const query = new URLSearchParams({ symbol, from: String(unixFrom), to: String(unixTo) })
      let response: Response
      try {
        response = await fetchImpl(`${url}/bars?${query.toString()}`, { method: 'GET', signal, redirect: 'error' })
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
        return { state: 'unreadable', detail: 'the answer is not JSON' }
      }
      const parsed = BarsSnapshotSchema.safeParse(body)
      if (!parsed.success) {
        const [issue] = parsed.error.issues
        return { state: 'unreadable', detail: issue === undefined ? 'not bars' : `${issue.path.join('.')}: ${issue.message}` }
      }
      // Asked for one symbol; an answer about another is not an answer.
      if (parsed.data.symbol !== symbol) return { state: 'unreadable', detail: `asked for ${symbol}, answered ${parsed.data.symbol}` }
      return { state: 'present', snapshot: parsed.data }
    },
  }
}
