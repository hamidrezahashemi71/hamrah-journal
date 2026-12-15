import { DAY_SECONDS, brokerDayOfUnix } from '../../shared/broker-day.ts'
import type { Alert, Fired } from '../../shared/live-guard/facts.ts'
import { NEWS_WEIGHT_WINDOW_MINUTES, activeCurrencies, currenciesOf } from '../../shared/news/calendar.ts'
import { newsAlerts } from '../../shared/news/news-alerts.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { listAlertsOfBrokerDay } from '../repository/alert-events.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listIgnoredNews } from '../repository/news-ignores.ts'
import type { CalendarSource, WholeCalendar } from './calendar-source.ts'

/**
 * **The recorder's calendar, read each tick, as R22 and R23** (5L-D, D-549, D-550). Called by the live guard's tick
 * for the account it is watching.
 *
 * - **The file is the EA's**, read through `calendar-source.ts` — the reader the news-day marks share (WRAP-2): a file
 *   caught mid-rewrite is not a calendar, and the last whole one stands until the next is.
 * - **What the guard says about it** (`calendar()`): `none` — no whole file for this login, so no news alert can fire
 *   (said on the day view, never a silent "all clear"); `stale` — the EA has not rewritten it for over two hours, so
 *   the recorder is not running, and the events are still judged; `fresh`.
 * - **The account's currencies are its own instruments'** (XAUUSD → USD): news on a currency it does not trade fires
 *   nothing.
 * - A window that opened before broker midnight is not opened again after it: yesterday's R23 is read too.
 */
export type CalendarState = 'none' | 'stale' | 'fresh'

/** The EA rewrites the file every hour; past two, it is not running. */
const STALE_AFTER_SECONDS = 2 * 60 * 60

/** The calendar as a look finds it at `brokerNow` — none, stale past two hours, or fresh. One rule for the pass and the snapshot (SCAN-1, D-1194). */
export function calendarStateAt(calendar: Pick<WholeCalendar, 'written_unix'> | null, brokerNow: number): CalendarState {
  if (calendar === null) return 'none'
  return brokerNow - calendar.written_unix > STALE_AFTER_SECONDS ? 'stale' : 'fresh'
}

export interface NewsPassDeps {
  readonly db: Db
  /** The recorder's calendar, read through the one shared reader (WRAP-2). */
  readonly calendar: CalendarSource
}

export interface NewsPass {
  look(input: { readonly account: Account; readonly login: number; readonly brokerNow: number; readonly fired: readonly Fired[] }): Alert[]
  /** What the last look found of the calendar. */
  calendar(): CalendarState
  /**
   * The currencies with a high-impact release within ±30 minutes at the last look — w_news's input (CTX-1, D-560). Null
   * unless the calendar is `fresh`: a missing or stale file says nothing about the next half hour, and the sizing
   * shows «نامعلوم» rather than an all-clear.
   */
  active(): readonly string[] | null
}

export function createNewsPass(deps: NewsPassDeps): NewsPass {
  let state: CalendarState = 'none'
  let active: readonly string[] | null = null

  return {
    look({ account, login, brokerNow, fired }) {
      const calendar = deps.calendar.of(login)
      state = calendarStateAt(calendar, brokerNow)
      if (calendar === null) return ((active = null), [])
      active = state === 'fresh' ? activeCurrencies(calendar.events, brokerNow, NEWS_WEIGHT_WINDOW_MINUTES) : null

      const currencies = new Set(listInstruments(deps.db, account.id).flatMap((instrument) => currenciesOf(instrument.symbol)))
      if (currencies.size === 0) return []
      const yesterday = brokerDayOfUnix(brokerNow - DAY_SECONDS)
      const windowsOpened: Fired[] = listAlertsOfBrokerDay(deps.db, account.id, yesterday)
        .filter((alert) => alert.rule === 'R23')
        .map((alert) => ({ rule: alert.rule, subject: alert.subject, step: alert.step, broker_time_unix: 0 }))
      return newsAlerts({
        events: calendar.events, currencies, brokerNow, ignored: new Set(listIgnoredNews(deps.db, account.id)), fired: [...fired, ...windowsOpened],
      })
    },
    calendar: () => state,
    active: () => active,
  }
}
