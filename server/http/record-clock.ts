import { measurementOf } from '../../shared/broker-clock.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'

/**
 * **Keep the broker's clock as this read measured it** (owner's ruling, day 23B-3: stored on every read that measures
 * it). Called by each route that reads MetaTrader's deals — the day sync and "sync what's missing" (and so the
 * reconciliation's causes), and by the live guard's tick — so the history fills on its own before 2026-10-25, the day Alpari's
 * clock is expected to move.
 *
 * Kept only when it is this account's broker: the terminal is on the login the account is bound to (D-244). A reading
 * of another login's server says nothing about this account's deals. An unmeasured clock is never stored. This is the
 * one write a read makes, and it writes no card.
 */
export function recordMeasuredClock(db: Db, account: Account, snapshot: DealsSnapshot, now: Date): void {
  if (bindingOf(account.mt5_account_number, snapshot.account.number) !== 'matching') return
  const measurement = measurementOf(snapshot.clock)
  if (measurement === null) return
  recordOffset(db, { account_id: account.id, login: snapshot.account.number, ...measurement, measured_at: nowIsoWithOffset(now) })
}
