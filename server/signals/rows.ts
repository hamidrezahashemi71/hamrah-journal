import { callsFor, contextAt } from '../../shared/day-context/alignment.ts'
import { activeCurrencies, currenciesOf, NEWS_BLOCK_MINUTES } from '../../shared/news/calendar.ts'
import type { DayContext } from '../../shared/schemas/day-context.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import { M1_SECONDS } from '../../shared/sp2l/bars.ts'
import { sidesFor, type Sp2lHit } from '../../shared/sp2l/detect.ts'
import type { WholeCalendar } from '../live/calendar-source.ts'

/**
 * **A hit becomes a signal row** (SIG-A items 2 and 3, D-856). Pure.
 *
 * - **The moment** is the key bar's close — `key_time + 60` — when the pattern exists and an alert could first have gone
 *   out. Everything about the moment is judged there.
 * - **The context in force** is the day's call **on the pass's symbol** (`callsFor`, DAY-SYMBOLS-1, D-1223) at that moment
 *   (`contextAt`, as R25/R26 judge a fill), so a minute caught
 *   up later is still judged by the call that stood then — **from every call of the day**: his own, the proposal he
 *   confirmed, or a re-check he adopted, whichever is latest at the minute (UX-11 item 31, his ruling 19:38, D-1053; a
 *   signal is stamped once, at its own minute, so a later call cannot rewrite it). On a trend day only a with-direction
 *   hit is kept; on a RANGE day, or before any call, both sides are kept and the row says which (SIG-A §2) — «ساختار
 *   تعیین نشده» means no structure of any kind had been set yet. An unconfirmed proposal is never read here.
 * - **News** (item 3): a high-impact release of one of the symbol's currencies within ±15 minutes of the moment → 1.
 *   When the recorder's calendar is missing, or does not cover that half hour whole, or the symbol names no currency the
 *   calendar knows, the answer is unknown — NULL — never 0 (D-565: a day the file does not cover says nothing about that
 *   day's news). The ±15 is `NEWS_BLOCK_MINUTES` (`shared/news/calendar.ts`), which BRK-3's buckets read too.
 */

export interface RowFacts {
  readonly accountId: string
  readonly symbol: string
  readonly priceScale: number
  readonly offsetMinutes: number
  /** The broker day's calls, every one and of every symbol, in the order they were made (D-1053): the hit reads its own. */
  readonly calls: readonly DayContext[]
  readonly calendar: WholeCalendar | null
  readonly detectedAt: string
  readonly newId: () => string
}

/** When a hit exists: its key bar's close, broker clock. */
export const completedAt = (hit: Sp2lHit): number => hit.key_time + M1_SECONDS

export function newsBlocked(calendar: WholeCalendar | null, symbol: string, brokerAt: number): 0 | 1 | null {
  const window = NEWS_BLOCK_MINUTES * 60
  if (calendar === null || brokerAt - window < calendar.from_unix || brokerAt + window > calendar.to_unix) return null
  const currencies = currenciesOf(symbol)
  // A symbol whose currencies cannot be named (GOLD, US30) was checked against nothing: unknown, never "no news".
  if (currencies.length === 0) return null
  return activeCurrencies(calendar.events, brokerAt, NEWS_BLOCK_MINUTES).some((currency) => currencies.includes(currency)) ? 1 : 0
}

export function signalRows(hits: readonly Sp2lHit[], facts: RowFacts): Signal[] {
  const rows: Signal[] = []
  for (const hit of hits) {
    const at = completedAt(hit)
    const call = contextAt(callsFor(facts.calls, facts.symbol), (at - facts.offsetMinutes * 60) * 1000)
    if (!sidesFor(call?.context ?? null).includes(hit.side)) continue
    rows.push({
      id: facts.newId(),
      account_id: facts.accountId,
      symbol: facts.symbol,
      signal_time: hit.signal_time,
      broker_day: brokerDayOfUnix(hit.signal_time),
      side: hit.side,
      e1_scaled: hit.e1_scaled,
      sl_scaled: hit.sl_scaled,
      tp_scaled: hit.tp_scaled,
      atr_scaled: hit.atr_scaled,
      price_scale: facts.priceScale,
      broker_offset_minutes: facts.offsetMinutes,
      context_in_force: call?.context ?? 'NONE',
      news_blocked: newsBlocked(facts.calendar, facts.symbol, at),
      status: 'SHADOW',
      detected_at: facts.detectedAt,
    })
  }
  return rows
}
