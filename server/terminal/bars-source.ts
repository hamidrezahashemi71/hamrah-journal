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
  return {
    async readBars(symbol, unixFrom, unixTo, outer) {
      const answer = await fetchBars({ baseUrl, fetchImpl, timeoutMs }, new URLSearchParams({ symbol, from: String(unixFrom), to: String(unixTo) }), outer)
      if (answer.state !== 'body') return answer
      const parsed = BarsSnapshotSchema.safeParse(answer.body)
      if (!parsed.success) return { state: 'unreadable', detail: issueOf(parsed.error.issues) }
      // Asked for one symbol; an answer about another is not an answer.
      if (parsed.data.symbol !== symbol) return { state: 'unreadable', detail: `asked for ${symbol}, answered ${parsed.data.symbol}` }
      return { state: 'present', snapshot: parsed.data }
    },
  }
}

/**
 * **The same read with each bar's open and close — `GET /bars?…&ohlc=1`** (SIG-A, D-852; the owner's ruling of
 * 2026-10-31 amending D-474): the SP2L detector's and the 09:30 context's bars. Held as strictly as the plain read, in
 * this same file. A connector from before the flag ignores it and answers the three-field bar: that is
 * `old_connector` — restart it once — never "no bars" and never a bar with a guessed open.
 */
const OhlcBarSchema = z.strictObject({
  time: z.int().positive(),
  open_scaled: ScaledPriceSchema,
  high_scaled: ScaledPriceSchema,
  low_scaled: ScaledPriceSchema,
  close_scaled: ScaledPriceSchema,
}).refine(
  (bar) => bar.low_scaled <= Math.min(bar.open_scaled, bar.close_scaled) && Math.max(bar.open_scaled, bar.close_scaled) <= bar.high_scaled,
  'a bar holds its open and close between its low and its high',
)

export const OhlcBarsSnapshotSchema = z.strictObject({
  symbol: BrokerSymbolSchema,
  timeframe: ExcursionTimeframeSchema,
  price_scale: PriceScaleSchema,
  // The detector takes pre/sig/key by row, and a row's minute is a signal's identity: whole minutes, each once, in order.
  bars: z.array(OhlcBarSchema).refine(
    (bars) => bars.every((bar, index) => bar.time % 60 === 0 && (index === 0 || bar.time > (bars[index - 1]?.time ?? 0))),
    'bars open on whole minutes, each once, in ascending order',
  ),
})
export type OhlcBarsSnapshot = z.infer<typeof OhlcBarsSnapshotSchema>

export type OhlcBarsReading =
  | { readonly state: 'present'; readonly snapshot: OhlcBarsSnapshot }
  | { readonly state: 'absent'; readonly reason: 'connector' | 'terminal' | 'route' | 'old_connector' }
  | { readonly state: 'unreadable'; readonly detail: string }

export interface OhlcBarsSource {
  /** The M1 bars of `symbol` with their open and close, opening minute in `[unixFrom, unixTo]`, broker clock, both inclusive. */
  readOhlcBars(symbol: string, unixFrom: number, unixTo: number, signal?: AbortSignal): Promise<OhlcBarsReading>
}

export const NO_OHLC_BARS: OhlcBarsSource = { readOhlcBars: () => Promise.resolve({ state: 'absent', reason: 'connector' }) }

export function createOhlcBarsSource(baseUrl: string, fetchImpl: typeof fetch = fetch, timeoutMs: number = BARS_TIMEOUT_MS): OhlcBarsSource {
  return {
    async readOhlcBars(symbol, unixFrom, unixTo, outer) {
      const answer = await fetchBars({ baseUrl, fetchImpl, timeoutMs }, new URLSearchParams({ symbol, from: String(unixFrom), to: String(unixTo), ohlc: '1' }), outer)
      if (answer.state !== 'body') return answer
      const parsed = OhlcBarsSnapshotSchema.safeParse(answer.body)
      if (!parsed.success) {
        // The three-field bar of a connector that did not know the flag.
        if (BarsSnapshotSchema.safeParse(answer.body).success) return { state: 'absent', reason: 'old_connector' }
        return { state: 'unreadable', detail: issueOf(parsed.error.issues) }
      }
      if (parsed.data.symbol !== symbol) return { state: 'unreadable', detail: `asked for ${symbol}, answered ${parsed.data.symbol}` }
      return { state: 'present', snapshot: parsed.data }
    },
  }
}

type Fetched =
  | { readonly state: 'body'; readonly body: unknown }
  | { readonly state: 'absent'; readonly reason: 'connector' | 'terminal' | 'route' }
  | { readonly state: 'unreadable'; readonly detail: string }

/** The one GET both reads make: every way of not getting an answer is a named state. */
async function fetchBars(
  { baseUrl, fetchImpl, timeoutMs }: { readonly baseUrl: string; readonly fetchImpl: typeof fetch; readonly timeoutMs: number },
  query: URLSearchParams,
  outer: AbortSignal | undefined,
): Promise<Fetched> {
  const url = baseUrl.replace(/\/+$/, '')
  const signal = outer === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)])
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
  try {
    return { state: 'body', body: await response.json() }
  } catch {
    return { state: 'unreadable', detail: 'the answer is not JSON' }
  }
}

function issueOf(issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[]): string {
  const [issue] = issues
  return issue === undefined ? 'not bars' : `${issue.path.map(String).join('.')}: ${issue.message}`
}
