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
  return {
    url,
    async read(outer) {
      const signal = outer === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)])

      let response: Response
      try {
        response = await fetchImpl(`${url}/snapshot`, { method: 'GET', signal, redirect: 'error' })
      } catch (cause: unknown) {
        if (outer?.aborted === true) throw cause
        return { state: 'absent', reason: 'connector' }
      }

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
  }
}

async function errorOf(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null)
  return typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
    ? body.error
    : 'no reason given'
}
