import { LiveSnapshotSchema, type LiveReading } from '../../shared/schemas/live.ts'

/**
 * **The connector's `GET /live`, as the live risk guard reads it** (5L-A, D-387) — an outbound adapter beside
 * `connector.ts`, kept apart so that file and every `TerminalSource` fake stay as they are.
 *
 * GET only and bounded. **Every way of not getting the figures is a named state, never a guess**: no connector, no
 * terminal, a connector from before this route existed (404), or an answer of another shape. The guard shows which
 * one it is and judges nothing from it.
 */
export interface LiveSource {
  readLive(signal?: AbortSignal): Promise<LiveReading>
}

/** The default for a journal mounted with no connector to read: every read is an absent connector. */
export const NO_LIVE: LiveSource = { readLive: () => Promise.resolve({ state: 'absent', reason: 'connector' }) }

/** The guard polls every few seconds; a read slower than this is an absent connector, not a stuck tick. */
const LIVE_TIMEOUT_MS = 2000

export function createLiveSource(baseUrl: string, fetchImpl: typeof fetch = fetch, timeoutMs: number = LIVE_TIMEOUT_MS): LiveSource {
  const url = baseUrl.replace(/\/+$/, '')
  return {
    async readLive(outer) {
      const signal = outer === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)])
      let response: Response
      try {
        response = await fetchImpl(`${url}/live`, { method: 'GET', signal, redirect: 'error' })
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
      const parsed = LiveSnapshotSchema.safeParse(body)
      if (parsed.success) return { state: 'present', snapshot: parsed.data }
      const [issue] = parsed.error.issues
      return { state: 'unreadable', detail: issue === undefined ? 'not a live snapshot' : `${issue.path.join('.')}: ${issue.message}` }
    },
  }
}
