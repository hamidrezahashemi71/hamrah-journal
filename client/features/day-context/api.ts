import { hc } from 'hono/client'

import type { Suggestion } from '../../../shared/day-context/v2.ts'
import type { DayContextInput, DayContextsView } from '../../../shared/schemas/day-context.ts'
import type { DayContextAppType } from '../../../server/http/day-context-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * The day's context (CTX-1, D-559) — on its own sub-app, mounted beside the live guard's. A journal read and a journal
 * write: nothing here reaches MetaTrader.
 */
const contexts = hc<DayContextAppType>('/api/day-context')

/** Said on the window after every call he makes, so the header, the calculator and the panel all read it again. */
export const CONTEXT_CHANGED = 'hamrah:day-context'

export async function readDayContexts(accountId: string, day: string, signal: AbortSignal): Promise<DayContextsView> {
  return unwrap<DayContextsView>(await contexts.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}

/** The current day's calls — the broker's day by the server's own clock. */
export async function readTodayContexts(accountId: string, signal: AbortSignal): Promise<DayContextsView> {
  return unwrap<DayContextsView>(await contexts.accounts[':id'].today.$get({ param: { id: accountId } }, { init: { signal } }))
}

export async function setDayContext(accountId: string, day: string, input: DayContextInput): Promise<DayContextsView> {
  const view = await unwrap<DayContextsView>(await contexts.accounts[':id'].days[':day'].$post({ param: { id: accountId, day }, json: input }))
  window.dispatchEvent(new Event(CONTEXT_CHANGED))
  announceDayChanged()
  return view
}

/** «پیشنهاد از آمار» (v2): per bucket, what his own trades suggest and the two counts. A read — nothing is applied. */
export type ContextSuggestions = Readonly<Record<'RANGE' | 'AGAINST', Suggestion>>

export async function readSuggestions(accountId: string, signal: AbortSignal): Promise<ContextSuggestions> {
  return unwrap<ContextSuggestions>(await contexts.accounts[':id'].suggestion.$get({ param: { id: accountId } }, { init: { signal } }))
}
