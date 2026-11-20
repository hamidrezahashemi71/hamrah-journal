import { clockBasis } from '../../shared/clock-history.ts'
import { currenciesOf } from '../../shared/news/calendar.ts'
import { newsDays, UNKNOWN_NEWS_DAY, type NewsDay } from '../../shared/news/news-days.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listIgnoredNews } from '../repository/news-ignores.ts'
import type { CalendarSource } from './calendar-source.ts'

/**
 * **The news days of an account** (WRAP-2 item 2, D-565): the recorder's calendar for its login, its instruments'
 * currencies, the releases he set aside and its measured broker clock, put through the pure `newsDays`. Read only.
 * Beside the calendar it reads, below every layer that asks — the news route, the day review and its export, the 09:30
 * prep, and the send dialog's warning rows (UX-11A2 item 6) — so none of them reaches into another's route.
 *
 * An account bound to no login has no calendar: every day is `unknown`, and the page shows no badge.
 */
export function newsDaysOf(db: Db, calendar: CalendarSource, account: Account, days: readonly string[]): Record<string, NewsDay> {
  const login = account.mt5_account_number
  const offset = login === null ? null : (clockBasis(listOffsetsFor(db, account.id, login), null)?.storedFrom?.offset_minutes ?? null)
  return newsDays({
    calendar: login === null ? null : calendar.of(login),
    currencies: new Set(listInstruments(db, account.id).flatMap((instrument) => currenciesOf(instrument.symbol))),
    ignored: new Set(listIgnoredNews(db, account.id)),
    days,
    offsetMinutes: offset,
    localIso: nowIsoWithOffset,
  })
}

/** One day's, for the review and the export — `unknown` when no calendar is wired, as in every test that names none. */
export function newsDayOf(db: Db, calendar: CalendarSource | undefined, account: Account, day: string): NewsDay {
  return calendar === undefined ? UNKNOWN_NEWS_DAY : (newsDaysOf(db, calendar, account, [day])[day] ?? UNKNOWN_NEWS_DAY)
}
