import { hc } from 'hono/client'

import type { Suggestion } from '../../../shared/day-context/v2.ts'
import type { DayContextInput, DayContextsView, DayContextValue, RecheckAnswer } from '../../../shared/schemas/day-context.ts'
import type { DayContextAppType } from '../../../server/http/day-context-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * The day's context (CTX-1, D-559) — on its own sub-app, mounted beside the live guard's. A journal read and a journal
 * write; only the re-check (UX-10B, D-1019) reads MetaTrader's bars, through the server, and only on his press.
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

/** «بررسی دوبارهٔ ساختار»: the last 102 closed M5 bars, measured now. A read — nothing is stored. */
export async function readRecheck(accountId: string, day: string): Promise<RecheckAnswer> {
  return unwrap<RecheckAnswer>(await contexts.accounts[':id'].days[':day'].recheck.$get({ param: { id: accountId, day } }))
}

/** What became of his «پذیرفتن» of a re-check. */
export type AdoptOutcome =
  | { readonly state: 'adopted' }
  /** Measured again at the press, the reading had moved on: this is the new one, and nothing was written. */
  | { readonly state: 'changed'; readonly answer: RecheckAnswer }
  /** The bars could not be measured at the press: why, and nothing was written. */
  | { readonly state: 'unread'; readonly answer: RecheckAnswer }
  /** He made another call while the bars were being read: his call stands, and nothing was written. */
  | { readonly state: 'call-changed' }
  | { readonly state: 'refused' }

/**
 * The label he saw, and the symbol it measured; the server measures again and writes its own reading, with its own clock
 * and the symbol of the bars it read (DAY-SYMBOLS-1, D-1216).
 */
export async function adoptRecheck(accountId: string, day: string, context: DayContextValue, symbol: string): Promise<AdoptOutcome> {
  const response = await contexts.accounts[':id'].days[':day'].$post({ param: { id: accountId, day }, json: { context, note: '', source: 'RECHECK', symbol } })
  if (response.status === 409) {
    const body = await response.json()
    if ('recheck' in body) return { state: body.refused === 'RECHECK_CHANGED' ? 'changed' : 'unread', answer: body.recheck }
    if (body.refused !== 'CALL_CHANGED') return { state: 'refused' }
    window.dispatchEvent(new Event(CONTEXT_CHANGED))
    return { state: 'call-changed' }
  }
  await unwrap<DayContextsView>(response)
  window.dispatchEvent(new Event(CONTEXT_CHANGED))
  announceDayChanged()
  return { state: 'adopted' }
}

/** «پیشنهاد از آمار» (v2): per bucket, what his own trades suggest and the two counts. A read — nothing is applied. */
export type ContextSuggestions = Readonly<Record<'RANGE' | 'AGAINST', Suggestion>>

export async function readSuggestions(accountId: string, signal: AbortSignal): Promise<ContextSuggestions> {
  return unwrap<ContextSuggestions>(await contexts.accounts[':id'].suggestion.$get({ param: { id: accountId } }, { init: { signal } }))
}
