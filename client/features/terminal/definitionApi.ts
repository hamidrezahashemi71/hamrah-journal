import { hc } from 'hono/client'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { DefinitionAnswer } from '../../../server/http/instrument-define.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * **An account's own definition of a symbol, read from its terminal and written once** (INSTR-1, migration 0027).
 * Typed from the terminal route's own type, as `api.ts` beside it is (D-007, D-241).
 *
 * The read is the preview: what would be stored, or why nothing may be. **Whose definition it is, is never sent** —
 * the server takes the account from the login that answered. The write happens only when he presses the control, and
 * the server re-reads the terminal and re-judges before writing, so a preview seconds old cannot become a row.
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export type { DefinitionAnswer }

export async function readDefinition(symbol: string, signal: AbortSignal): Promise<DefinitionAnswer> {
  return unwrap<DefinitionAnswer>(await terminal.definitions[':symbol'].$get({ param: { symbol } }, { init: { signal } }))
}

/**
 * **A refusal is an answer, not a thrown error** (D-272's rule): a 409 carries the server's own new judgement — the
 * row that already stands, or the reason nothing may be stored — and the screen words it in his language.
 */
export type DefineResult =
  | { readonly state: 'defined'; readonly instrument: Instrument }
  | { readonly state: 'refused'; readonly answer: DefinitionAnswer }
  | { readonly state: 'failed'; readonly error: string }

export async function defineInstrument(symbol: string): Promise<DefineResult> {
  const response = await terminal.definitions[':symbol'].$post({ param: { symbol } })
  if (response.status === 201) {
    const instrument = await response.json()
    announceDayChanged()
    return { state: 'defined', instrument }
  }

  const body = ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown>
  if (response.status === 409 && typeof body.answer === 'object' && body.answer !== null) {
    return { state: 'refused', answer: body.answer as DefinitionAnswer }
  }
  return { state: 'failed', error: typeof body.error === 'string' ? body.error : String(response.status) }
}
