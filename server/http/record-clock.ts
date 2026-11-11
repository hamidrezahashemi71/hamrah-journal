import { measurementOf } from '../../shared/broker-clock.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { countClockRead } from '../repository/day-watch.ts'

/**
 * **Keep the broker's clock as this read measured it** (owner's ruling, day 23B-3: stored on every read that measures
 * it). Called by each route that reads MetaTrader's deals — the day sync and "sync what's missing" (and so the
 * reconciliation's causes), and by the live guard's tick — so the history fills on its own before 2026-10-25, the day Alpari's
 * clock is expected to move.
 *
 * Kept only when it is this account's broker: the terminal is on the login the account is bound to (D-244). A reading
 * of another login's server says nothing about this account's deals. An unmeasured clock is never stored. This is the
 * one write a read makes, and it writes no card — with the day's count of such readings beside it (WATCH-1, D-955:
 * `day_watch.clock_reads`, every measuring read, a repeat of the offset included, filed under the measurement's own day).
 * **The count never costs the read it rides on** (`data-integrity-reviewer`, D-956): one not kept is said and the sync,
 * the guard's deals read or the replay goes on — as SIG-A's pass treats its own watch writes. Not counted for a
 * simulator account: SIG-A's pass never watches one, so the rows would say nothing (D-956).
 */
export function recordMeasuredClock(db: Db, account: Account, snapshot: DealsSnapshot, now: Date): void {
  if (bindingOf(account.mt5_account_number, snapshot.account.number) !== 'matching') return
  const measurement = measurementOf(snapshot.clock)
  if (measurement === null) return
  recordOffset(db, { account_id: account.id, login: snapshot.account.number, ...measurement, measured_at: nowIsoWithOffset(now) })
  if (account.account_type === 'SIM') return
  try {
    countClockRead(db, account.id, measurement.broker_day)
  } catch (cause: unknown) {
    console.error(new Error(`[clock] the day's clock reading was not counted: ${account.id}|${measurement.broker_day}`, { cause }))
  }
}
