import { hc } from 'hono/client'

import type { Card } from '../../../shared/schemas/card.ts'
import type { DaySyncAnswer } from '../../../server/http/day-sync.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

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

export type Choices = {
  readonly ticked: readonly string[]
  readonly linked: readonly string[]
  readonly with_plan: readonly string[]
  /** The closures he confirms — all the preview offered, or none (23B-5, one tick for the group). */
  readonly closed: readonly string[]
  /** The stop rows he confirms — all the preview offered, or none (23C-2, one tick for the group). */
  readonly stopped: readonly string[]
  /** The add rows he says are not adds (5L-B2): written as the first leg of a pyramid of their own. */
  readonly not_adds: readonly string[]
}

export async function applyDaySync(day: string, accountId: string, fingerprint: string, choices: Choices): Promise<ApplyResult> {
  const json = { day, account: accountId, fingerprint, ...lists(choices) }
  return announced(applied(await terminal['day-sync'].$post({ json })))
}

/** "Sync what's missing" (23B-2): the same preview and confirm, over every day since the account opened. */
export async function readMissingSync(accountId: string, signal: AbortSignal): Promise<DaySyncAnswer> {
  return unwrap<DaySyncAnswer>(await terminal['missing-sync'].$get({ query: { account: accountId } }, { init: { signal } }))
}

export async function applyMissingSync(accountId: string, fingerprint: string, choices: Choices): Promise<ApplyResult> {
  return announced(applied(await terminal['missing-sync'].$post({ json: { account: accountId, fingerprint, ...lists(choices) } })))
}

const lists = ({ ticked, linked, with_plan, closed, stopped, not_adds }: Choices) => ({
  ticked: [...ticked], linked: [...linked], with_plan: [...with_plan], closed: [...closed], stopped: [...stopped], not_adds: [...not_adds],
})

/** One reading of a confirm's answer, for both syncs: they share the server's apply (`sync-apply.ts`). */
async function applied(response: Response): Promise<ApplyResult> {
  const body: unknown = await response.json()
  if (response.status === 201) return { state: 'written', written: (body as { written: Card[] }).written }
  if (response.status === 409 && typeof body === 'object' && body !== null && 'answer' in body) {
    return { state: 'changed', answer: (body as { answer: DaySyncAnswer }).answer }
  }
  const message = typeof body === 'object' && body !== null && 'error' in body ? String(body.error) : 'refused'
  return { state: 'refused', message }
}
