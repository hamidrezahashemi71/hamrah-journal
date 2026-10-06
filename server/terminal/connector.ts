import { BrokerSpecSchema, type SpecReading } from '../../shared/schemas/instrument-spec.ts'
import { TerminalSnapshotSchema, type TerminalReading } from '../../shared/schemas/terminal.ts'

/**
 * **The journal's side of the MetaTrader connector** (day 16) — an outbound adapter, like `server/media/`.
 *
 * `read` is the only thing that ever contacts the connector, and only the `/api/terminal` route calls it: no
 * startup call, no timer, no other route (`PHASE2_MT5_FILL_SPEC.md` §9–§10, D-241). It asks with GET and
 * nothing else — the connector answers nothing else, and the read-only rule is `SPEC.md` §2's.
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
}

export const DEFAULT_CONNECTOR_URL = 'http://127.0.0.1:18813'

/** A bound on the wait, so "absent" is an answer rather than a spinner (the day-16 brief, §3). */
const TIMEOUT_MS = 1500

export function createTerminalSource(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = TIMEOUT_MS,
): TerminalSource {
  const url = baseUrl.replace(/\/+$/, '')

  /**
   * Everything the two reads share: the bounded wait, absence of the connector, absence of the terminal,
   * and a body that is not JSON. Only what a successful answer *means* differs, so only that is passed in.
   */
  async function get(path: string, outer: AbortSignal | undefined): Promise<Response | 'absent-connector'> {
    const signal = outer === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)])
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
