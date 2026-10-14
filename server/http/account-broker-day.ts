import { brokerDayOfUnix, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'

/**
 * **The account's broker day at an instant, by its last measured clock** — null when the account has no login or its
 * clock was never measured. Shared by the price alerts (5L-D) and the day's context (CTX-1), so the two can never
 * disagree about which day "today" is.
 */
export function accountBrokerDay(db: Db, account: Account, instant: Date): string | null {
  if (account.mt5_account_number === null) return null
  const offset = clockBasis(listOffsetsFor(db, account.id, account.mt5_account_number), null)?.storedFrom?.offset_minutes
  return offset === undefined ? null : brokerDayOfUnix(brokerNowUnix(instant, offset))
}
