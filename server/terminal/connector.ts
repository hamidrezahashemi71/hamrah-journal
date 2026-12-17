import { withoutRefusedPositions } from '../../shared/refused-deals.ts'
import { DealsSnapshotSchema, type DealsReading } from '../../shared/schemas/deal.ts'
import { BrokerSpecSchema, type SpecReading } from '../../shared/schemas/instrument-spec.ts'
import { TerminalSnapshotSchema, type TerminalReading } from '../../shared/schemas/terminal.ts'

/**
 * **The journal's side of the MetaTrader connector** (day 16) — an outbound adapter, like `server/media/`.
 *
 * `read` is called on a request only — the `/api/terminal` route, the checklist, the simulator's account, and the
 * executor's press (its preflight, send and replace read what MetaTrader holds waiting: RISK-FRAME-1 session 2,
 * D-1209): no startup call, no timer (`PHASE2_MT5_FILL_SPEC.md` §9–§10, D-241). It asks with GET and nothing
 * else — the connector answers nothing else, and the read-only rule is `SPEC.md` §2's.
 *
 * Every failure to reach it is **absence**, a normal state. An answer that is not the snapshot's shape is
 * **unreadable**, which is not the same thing and is never shown as if it were (D-241).
 */
export interface TerminalSource {
  /** Where it reads from, or null for the source that never reads — said by `/api/terminal` (§7's banner). */
  readonly url: string | null
  read(signal?: AbortSignal): Promise<TerminalReading>
  /**
   * One symbol's contract specification (day 19). A separate call rather than a field on the snapshot:
   * the journal asks about the symbols **it** holds, and those need no open order to be asked about.
   */
  readSpecification(symbol: string, signal?: AbortSignal): Promise<SpecReading>
  /**
   * The executed deals in a window, with the account they were read beside and the samples the broker
   * clock is measured from (day 21).
   *
   * **The bounds are whole seconds on the broker's own clock.** They are integers all the way to
   * MetaTrader because a naive `datetime` is read there in the host's time zone — measured, not assumed.
   * The window is deliberately generous, so which deals come back never depends on the clock verdict;
   * only the converted instant does.
   */
  readDeals(unixFrom: number, unixTo: number, signal?: AbortSignal, clockSymbol?: string | null): Promise<DealsReading>
  /**
   * **The same read over the account's whole life** (day 23B-2) — "sync what's missing" and the reconciliation's
   * causes. One call, the same answer as `readDeals`, under a longer bound: a history of weeks is more rows to
   * convert than a day's, on top of the connector's own wait for the quote to move.
   */
  readHistory(unixFrom: number, unixTo: number, signal?: AbortSignal, clockSymbol?: string | null): Promise<DealsReading>
}

export const DEFAULT_CONNECTOR_URL = 'http://127.0.0.1:18813'

/** A bound on the wait, so "absent" is an answer rather than a spinner (the day-16 brief, §3). */
const TIMEOUT_MS = 1500

/**
 * The deals read's own bound: the connector waits ~1.5 s inside it to watch the broker's quote move
 * (day 21), so 1500 ms would time out every single time. Still a bound, and still short enough that an
 * absent connector is an answer.
 */
const DEALS_TIMEOUT_MS = 5000

/** The whole-history read's bound (day 23B-2): still a bound, so an absent connector is still an answer. */
const HISTORY_TIMEOUT_MS = 15_000

export function createTerminalSource(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = TIMEOUT_MS,
  dealsTimeoutMs: number = DEALS_TIMEOUT_MS,
  historyTimeoutMs: number = HISTORY_TIMEOUT_MS,
): TerminalSource {
  const url = baseUrl.replace(/\/+$/, '')

  /**
   * Everything the two reads share: the bounded wait, absence of the connector, absence of the terminal,
   * and a body that is not JSON. Only what a successful answer *means* differs, so only that is passed in.
   */
  async function get(
    path: string,
    outer: AbortSignal | undefined,
    bound: number = timeoutMs,
  ): Promise<Response | 'absent-connector'> {
    const signal = outer === undefined ? AbortSignal.timeout(bound) : AbortSignal.any([outer, AbortSignal.timeout(bound)])
    try {
      return await fetchImpl(`${url}${path}`, { method: 'GET', signal, redirect: 'error' })
    } catch (cause: unknown) {
      if (outer?.aborted === true) throw cause
      return 'absent-connector'
    }
  }

  return {
    url,
    async read(outer) {
      const response = await get('/snapshot', outer)
      if (response === 'absent-connector') return { state: 'absent', reason: 'connector' }

      if (response.status === 503) return { state: 'absent', reason: 'terminal' }
      if (!response.ok) return { state: 'unreadable', detail: `the connector answered ${String(response.status)}: ${await errorOf(response)}` }

      let body: unknown
      try {
        body = await response.json()
      } catch {
        return { state: 'unreadable', detail: 'the connector did not answer with JSON' }
      }

      const parsed = TerminalSnapshotSchema.safeParse(body)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        return { state: 'unreadable', detail: `${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'not a snapshot'}` }
      }
      return { state: 'present', snapshot: parsed.data }
    },

    async readSpecification(symbol, outer) {
      const response = await get(`/symbol?name=${encodeURIComponent(symbol)}`, outer)
      if (response === 'absent-connector') return { state: 'absent', reason: 'connector' }

      if (response.status === 503) return { state: 'absent', reason: 'terminal' }

      /**
       * **A refusal the broker's own numbers forced is not a defect in this app** (day 19). The connector
       * says which by naming `conversion`, and the two are kept apart for D-241's reason: `unreadable` puts
       * "something is broken" on screen, and a broker whose volume step is not a whole hundredth of a lot
       * is not something breaking.
       */
      if (!response.ok) {
        const body = await bodyOf(response)
        if (body.reason === 'conversion') return { state: 'refused', detail: body.error }
        return { state: 'unreadable', detail: `the connector answered ${String(response.status)}: ${body.error}` }
      }

      let body: unknown
      try {
        body = await response.json()
      } catch {
        return { state: 'unreadable', detail: 'the connector did not answer with JSON' }
      }

      const parsed = BrokerSpecSchema.safeParse(body)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        return { state: 'unreadable', detail: `${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'not a specification'}` }
      }
      return { state: 'present', spec: parsed.data }
    },

    /**
     * **A longer deadline than the snapshot's, on purpose.** This read waits inside the connector to see
     * whether the broker's quote advances — the only way, with a quote time measured in whole seconds, to
     * tell a live market from a closed one — so the bound that makes "absent" an answer rather than a
     * spinner has to allow for that wait. The wait is the connector's; the deadline is ours.
     */
    async readDeals(unixFrom, unixTo, outer, clockSymbol) {
      return readDealsWithin(unixFrom, unixTo, outer, dealsTimeoutMs, clockSymbol ?? null)
    },

    async readHistory(unixFrom, unixTo, outer, clockSymbol) {
      return readDealsWithin(unixFrom, unixTo, outer, historyTimeoutMs, clockSymbol ?? null)
    },
  }

  async function readDealsWithin(
    unixFrom: number,
    unixTo: number,
    outer: AbortSignal | undefined,
    bound: number,
    clockSymbol: string | null,
  ): Promise<DealsReading> {
    // The symbol to sample the clock from when the read has no deal (WRAP-3-LIVE item 4, D-764) — the connector's only.
    const clock = clockSymbol === null ? '' : `&clock_symbol=${encodeURIComponent(clockSymbol)}`
    const response = await get(`/deals?from=${String(unixFrom)}&to=${String(unixTo)}${clock}`, outer, bound)
    if (response === 'absent-connector') return { state: 'absent', reason: 'connector' }

    if (response.status === 503) return { state: 'absent', reason: 'terminal' }

    /** The same separation as a specification's: a refusal the broker's numbers forced is not a defect. */
    if (!response.ok) {
      const body = await bodyOf(response)
      if (body.reason === 'conversion') return { state: 'refused', detail: body.error }
      return { state: 'unreadable', detail: `the connector answered ${String(response.status)}: ${body.error}` }
    }

    let body: unknown
    try {
      body = await response.json()
    } catch {
      return { state: 'unreadable', detail: 'the connector did not answer with JSON' }
    }

    const parsed = DealsSnapshotSchema.safeParse(body)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return { state: 'unreadable', detail: `${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'not a deal history'}` }
    }
    // A deal the connector refused takes its whole position out of the reading, here and once (D-518).
    return { state: 'present', snapshot: withoutRefusedPositions(parsed.data) }
  }
}

/** The connector's error body, as much of it as can be trusted. */
async function bodyOf(response: Response): Promise<{ reason: string | null; error: string }> {
  const body: unknown = await response.json().catch(() => null)
  const read = (key: string): string | null =>
    typeof body === 'object' && body !== null && key in body && typeof (body as Record<string, unknown>)[key] === 'string'
      ? ((body as Record<string, string>)[key] ?? null)
      : null
  return { reason: read('reason'), error: read('error') ?? 'no reason given' }
}

async function errorOf(response: Response): Promise<string> {
  return (await bodyOf(response)).error
}
