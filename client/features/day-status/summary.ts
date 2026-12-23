import { callsFor, currentContext } from '../../../shared/day-context/alignment.ts'
import type { NewsDay } from '../../../shared/news/news-days.ts'
import type { DayContext, DayContextValue } from '../../../shared/schemas/day-context.ts'
import { tomorrowAnswer, type SurviveFacts, type Tomorrow } from '../../../shared/survive/tomorrow.ts'
import { newsPlan } from '../news-day/newsDay.ts'

/** The news fact: minutes to the next release, inside a release's window, nothing more today, or a calendar not read. */
export type NewsFact = { readonly state: 'ahead'; readonly minutes: number } | { readonly state: 'window' } | { readonly state: 'none' } | { readonly state: 'unknown' }

/**
 * **The three live facts «وضعیت روز» keeps when folded** (UX-6A item 1, D-809): the context in force, «فردا معامله
 * می‌کنم؟»'s answer, and the next release. Each from the reader that already says it in full when the block is open —
 * `currentContext`, `tomorrowAnswer`, `newsPlan` — so the folded line can never say something the open block does not.
 * Pure: the clock is passed in.
 */
export interface DayStatusFacts {
  /** Null while no call is set (or the calls have not loaded). The day's own symbol's (DAY-SYMBOLS-1, D-1218). */
  readonly context: DayContextValue | null
  /**
   * On a day naming more than one symbol, each symbol's call in force, the day's own first — the line says them all,
   * «XAUUSD صعودی · US500 —» (D-1218). Empty on a day naming one, which the line says as before.
   */
  readonly contexts: readonly { readonly symbol: string; readonly context: DayContextValue | null }[]
  /** Null when there is nothing to answer: no limit set, a past day, or the guard not watching this account. */
  readonly tomorrow: Tomorrow['state'] | null
  readonly news: NewsFact
  /** «مکث» in force — its state's words (PAUSE-1, D-1122), said FIRST while there is one (law 2); null otherwise. */
  readonly pause: string | null
}

export function dayStatusFacts(input: {
  readonly calls: readonly DayContext[] | null
  /** The day's symbols, as the view lists them (`DayContextsView.symbols`). */
  readonly symbols: readonly string[]
  /** The guard's facts for this account, today — null otherwise. */
  readonly survive: SurviveFacts | null
  readonly news: NewsDay | undefined
  readonly nowMs: number
  /** The pause's state line, today's only (`usePauseLine`). */
  readonly pause?: string | null
}): DayStatusFacts {
  const calls = input.calls
  const inForce = (symbol: string | undefined): DayContextValue | null =>
    calls === null ? null : (currentContext(symbol === undefined ? calls : callsFor(calls, symbol))?.context ?? null)
  const context = inForce(input.symbols[0])
  const contexts = input.symbols.length > 1 ? input.symbols.map((symbol) => ({ symbol, context: inForce(symbol) })) : []
  const tomorrow = input.survive === null ? null : (tomorrowAnswer(input.survive)?.state ?? null)
  const countdown = newsPlan(input.news, input.nowMs)?.countdown ?? null
  const news: NewsFact = countdown !== null ? countdown : input.news?.state === 'known' ? { state: 'none' } : { state: 'unknown' }
  return { context, contexts, tomorrow, news, pause: input.pause ?? null }
}
