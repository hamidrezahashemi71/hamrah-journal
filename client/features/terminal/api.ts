import { hc } from 'hono/client'

import type { TerminalReading } from '../../../shared/schemas/terminal.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * What the MetaTrader terminal holds right now (day 16). A typed client built from the terminal route's own type,
 * because that route is mounted beside the app rather than inside it (D-241) — D-007's guarantee, kept.
 *
 * Read on request only. No timer, and nothing here writes (`PHASE2_MT5_FILL_SPEC.md` §10).
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export interface TerminalAnswer {
  connector_url: string | null
  reading: TerminalReading
}

export async function readTerminal(signal: AbortSignal): Promise<TerminalAnswer> {
  return unwrap<TerminalAnswer>(await terminal.index.$get(undefined, { init: { signal } }))
}
