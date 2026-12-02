import { brokerDayOfUnix, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { maySetContext } from '../../shared/day-context/may-set.ts'
import type { DayEdge } from '../../shared/day-pause/rule.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { localDay } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'

/**
 * **The account's broker day at an instant, by its last measured clock** — null when the account has no login or its
 * clock was never measured. Shared by the price alerts (5L-D) and the day's context (CTX-1), so the two can never
 * disagree about which day "today" is.
 */
export function accountBrokerDay(db: Db, account: Account, instant: Date): string | null {
  if (account.mt5_account_number === null) return null
  const offset = measuredOffsetOf(db, account.id, account.mt5_account_number)
  return offset === undefined ? null : brokerDayOfUnix(brokerNowUnix(instant, offset))
}

/** The offset of the login's last measured clock, in minutes — undefined when it was never measured. */
function measuredOffsetOf(db: Db, accountId: string, login: number): number | undefined {
  return clockBasis(listOffsetsFor(db, accountId, login), null)?.storedFrom?.offset_minutes
}

/**
 * **The day a call he makes from the header is filed under** — the day's context (CTX-1, D-559) and its mood (FIELD-1F,
 * D-613), by one rule so the two can never disagree: the account's broker day by its measured clock; his own local
 * day for an account bound to no login. Null: bound to a login whose clock was never measured — no broker day to name.
 */
export function headerCallDay(db: Db, account: Account, instant: Date): string | null {
  return dayEdgeOf(db, account, instant)?.day ?? null // one reading names the day and its end (data-integrity-reviewer, 2026-12-02)
}

/** Whether `day` takes a call now: only the current day does (`maySetContext`), and a login with no clock none. */
export function headerCallVerdict(db: Db, account: Account, day: string, instant: Date): 'OK' | 'NOT_TODAY' | 'NO_CLOCK' {
  const today = headerCallDay(db, account, instant)
  return today === null ? 'NO_CLOCK' : maySetContext(day, today)
}

/**
 * **The trading day at an instant, with the clock it is named by** (PAUSE-1, D-1119) — `headerCallDay`'s day by the same
 * reading, so the two never disagree, and the clock its start and end are read from (`dayMinuteMs`): the broker's, at the
 * login's measured offset; his own for an account bound to no login; null for a login whose clock was never measured. One
 * function names a pause's day and its end — never the page, never a second rule.
 */
export function dayEdgeOf(db: Db, account: Account, instant: Date): DayEdge | null {
  if (account.mt5_account_number === null) return { day: localDay(instant), clock: { zone: 'local' } }
  const offset = measuredOffsetOf(db, account.id, account.mt5_account_number)
  return offset === undefined ? null : { day: brokerDayOfUnix(brokerNowUnix(instant, offset)), clock: { zone: 'broker', offset_minutes: offset } }
}
