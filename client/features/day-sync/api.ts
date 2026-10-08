import { hc } from 'hono/client'

import type { Card } from '../../../shared/schemas/card.ts'
import type { DaySyncAnswer } from '../../../server/http/day-sync.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * The day sync's preview and its one write (23A-2). Typed from the terminal route's own type, as
 * `features/terminal/api.ts` is (D-007, D-241). Read on request only — no timer (§2).
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export async function readDaySync(day: string, accountId: string, signal: AbortSignal): Promise<DaySyncAnswer> {
  return unwrap<DaySyncAnswer>(await terminal['day-sync'].$get({ query: { day, account: accountId } }, { init: { signal } }))
}

/**
 * What the confirm came to. **A stale preview is not an error**: the server answers with the new one, and the
 * panel shows it in place of the old (D-322). Anything else the server refuses keeps its own sentence.
 */
export type ApplyResult =
  | { readonly state: 'written'; readonly written: readonly Card[] }
  | { readonly state: 'changed'; readonly answer: DaySyncAnswer }
  | { readonly state: 'refused'; readonly message: string }

export async function applyDaySync(
  day: string,
  accountId: string,
  fingerprint: string,
  choices: { readonly ticked: readonly string[]; readonly linked: readonly string[]; readonly with_plan: readonly string[] },
): Promise<ApplyResult> {
  const { ticked, linked, with_plan } = choices
  const json = { day, account: accountId, fingerprint, ticked: [...ticked], linked: [...linked], with_plan: [...with_plan] }
  const response = await terminal['day-sync'].$post({ json })
  const body: unknown = await response.json()
  if (response.status === 201) return { state: 'written', written: (body as { written: Card[] }).written }
  if (response.status === 409 && typeof body === 'object' && body !== null && 'answer' in body) {
    return { state: 'changed', answer: (body as { answer: DaySyncAnswer }).answer }
  }
  const message = typeof body === 'object' && body !== null && 'error' in body ? String(body.error) : 'refused'
  return { state: 'refused', message }
}
