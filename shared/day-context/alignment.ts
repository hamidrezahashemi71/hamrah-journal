import type { DayContextSource, DayContextValue } from '../schemas/day-context.ts'

/**
 * **How a position stands to the day's context** (CTX-1, D-559). Pure.
 *
 *   WITH     LONG on an UP day, SHORT on a DOWN day
 *   RANGE    any direction on a RANGE day
 *   AGAINST  LONG on a DOWN day, SHORT on an UP day
 *   UNSET    the day had no context when it was filled — weighted 1.00, and R26's subject
 */
export type Alignment = 'WITH' | 'RANGE' | 'AGAINST' | 'UNSET'

export function alignmentOf(direction: 'LONG' | 'SHORT', context: DayContextValue | null): Alignment {
  if (context === null) return 'UNSET'
  if (context === 'RANGE') return 'RANGE'
  return (direction === 'LONG') === (context === 'UP') ? 'WITH' : 'AGAINST'
}

/** A call as the fill-time rule needs it: whose, what, and when. No symbol: a call from before 0095, every symbol's. */
export interface ContextCall {
  readonly symbol: string | null
  readonly context: DayContextValue
  readonly set_at: string
}

/**
 * **The context in force at an instant** — the latest call made at or before it, or null when none was made yet. A
 * fill is judged against this, never against the day's final call: a LONG filled at 09:42 on a day turned نزولی → رنج
 * at 09:43 was filled against the context, and stays so.
 *
 * `calls` are one day's — for one symbol's call, passed through `callsFor` first — in the order they were made (the table's `set_at`, then `rowid`); two calls at one instant
 * resolve to the later-made.
 */
export function contextAt<C extends Pick<ContextCall, 'set_at'>>(calls: readonly C[], atMs: number): C | null {
  let found: C | null = null
  let foundMs = Number.NEGATIVE_INFINITY
  for (const call of calls) {
    const ms = Date.parse(call.set_at)
    if (ms <= atMs && ms >= foundMs) {
      found = call
      foundMs = ms
    }
  }
  return found
}

/**
 * **The calls the day's reference reads** (UX-10B, D-1019): every call but an adopted re-check. The 09:30 proposal and his
 * own calls stay the reference for the prep trend, a prep level's grade and size, the signals and the suggested weights,
 * whatever he adopts later. A call from before 0075 has no source and is one of them.
 */
export function referenceCalls<C extends { readonly source?: DayContextSource | null }>(calls: readonly C[]): C[] {
  return calls.filter((call) => call.source !== 'RECHECK')
}

/**
 * **A symbol's calls** (DAY-SYMBOLS-1, D-1218): a call is one symbol's, so a reader of symbol S reads S's own calls and
 * the ones that name no symbol. Those come only from before 0095, and they apply to every symbol of their day, as every
 * call did then. Another symbol's call is left out. The order is kept, so `contextAt` and `currentContext` read on.
 */
export function callsFor<C extends Pick<ContextCall, 'symbol'>>(calls: readonly C[], symbol: string): C[] {
  return calls.filter((call) => call.symbol === symbol || call.symbol === null)
}

/** The day's context as it stands now — its latest call. */
export function currentContext<C extends Pick<ContextCall, 'set_at'>>(calls: readonly C[]): C | null {
  return contextAt(calls, Number.POSITIVE_INFINITY)
}
