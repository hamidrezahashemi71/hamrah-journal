import { z } from 'zod'

import type { RecorderFileEntry } from '../../shared/stops/recorder-file.ts'

/**
 * **The connector's two file reads, for the stops** (day 23C-2; the reads are 23C-1's, D-371) — an outbound adapter
 * beside `connector.ts`, kept apart so that file and every `TerminalSource` fake stay as they are.
 *
 * GET only, bounded, and **anything but a well-formed answer is "not read"**: an absent connector, an older one that
 * answers 404, a non-OK status, a body of another shape. Not read is never "no files": an unread recorder would let
 * the log stand in for it as a live source (D-373), so the day sync then proposes no stop rows at all.
 */
export interface StopFileSource {
  /** Every `events-<account>-YYYYMMDD.csv`, verbatim; null when not read. */
  readRecorderFiles(account: number, signal?: AbortSignal): Promise<RecorderFileEntry[] | null>
  /** One local day's log lines naming the account (`date` is `YYYYMMDD`); null when absent, unreadable or not read. */
  readTerminalLog(account: number, date: string, signal?: AbortSignal): Promise<string[] | null>
}

/** The source of a journal with no connector — and the default for a route built without one. */
export const NO_STOP_FILES: StopFileSource = {
  readRecorderFiles: () => Promise.resolve(null),
  readTerminalLog: () => Promise.resolve(null),
}

export const RecorderAnswerSchema = z.object({
  files: z.array(z.union([
    z.strictObject({ name: z.string(), text: z.string() }),
    z.strictObject({ name: z.string(), unreadable: z.literal(true) }),
  ])),
})

export const LogAnswerSchema = z.union([
  z.object({ state: z.literal('present'), lines: z.array(z.string()) }),
  z.object({ state: z.enum(['absent', 'unreadable']) }),
])

/** A log read waits on nothing but the disk; a recorder read lists a folder. Both are short, and both are bounds. */
const STOP_FILES_TIMEOUT_MS = 3000

export function createStopFileSource(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = STOP_FILES_TIMEOUT_MS,
): StopFileSource {
  const url = baseUrl.replace(/\/+$/, '')

  async function getJson(path: string, outer: AbortSignal | undefined): Promise<unknown> {
    const signal = outer === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([outer, AbortSignal.timeout(timeoutMs)])
    try {
      const response = await fetchImpl(`${url}${path}`, { method: 'GET', signal, redirect: 'error' })
      return response.ok ? await response.json() : null
    } catch (cause: unknown) {
      if (outer?.aborted === true) throw cause
      return null
    }
  }

  return {
    async readRecorderFiles(account, outer) {
      const parsed = RecorderAnswerSchema.safeParse(await getJson(`/recorder-events?account=${String(account)}`, outer))
      return parsed.success ? parsed.data.files : null
    },
    async readTerminalLog(account, date, outer) {
      const parsed = LogAnswerSchema.safeParse(await getJson(`/terminal-log?account=${String(account)}&date=${date}`, outer))
      return parsed.success && parsed.data.state === 'present' ? parsed.data.lines : null
    },
  }
}
