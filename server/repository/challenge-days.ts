import type { Breach } from '../../shared/prop-challenge/challenge.ts'
import type { Db } from '../db/connection.ts'
import { COUNTED } from './alert-events.ts'
import { visible } from './card-visibility.ts'

/**
 * **What the challenge tracker reads of an account** (PROP-2, D-677) — reads only; the figures are `challenge.ts`'s.
 *
 * **A trading day is a broker day with at least one closed position** (DAY-REVIEW-1): a live card that settles a live
 * one — a `#result` of a `#trade`, a partial close included — on the broker's date of its exit, as MetaTrader stamped
 * it (`mt5_broker_time`); a result he typed by hand has no such stamp, and its day tab is the day. Which kinds settle
 * is the registry's to say (0014's `settles_card_id`); nothing here names a kind. A day of open positions only has no
 * result, so it is not one.
 */
export function listTradingDays(db: Db, accountId: string): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT COALESCE(substr(r.mt5_broker_time, 1, 10), r.day) AS broker_day
         FROM cards r JOIN cards t ON t.id = r.settles_card_id
        WHERE r.account_id = ? AND ${visible('live', 'r')} AND ${visible('live', 't')}
        ORDER BY broker_day`,
    )
    .all(accountId) as { broker_day: string }[]
  return rows.map((row) => row.broker_day)
}

/**
 * **The guard's first breach of the firm's ceilings on this account, any day** — R30's or R31's state row that moved to
 * `breach` (`r30-r31-prop-drawdown.ts`). The row is the memory: no column stores a breach. A voided one is no breach
 * (0072, D-1008): 53270668's R30 of 2026-11-16, measured on a day start of 4.92, is why.
 */
export function firstPropBreach(db: Db, accountId: string): Breach | null {
  const row = db
    .prepare(
      `SELECT rule, broker_day FROM alert_events
        WHERE account_id = ? AND rule IN ('R30', 'R31') AND subject = '' AND json_extract(measured, '$.state') = 'breach' AND ${COUNTED}
        ORDER BY unixepoch(occurred_at, 'subsec'), id LIMIT 1`,
    )
    .get(accountId) as { rule: 'R30' | 'R31'; broker_day: string } | undefined
  return row === undefined ? null : { rule: row.rule, broker_day: row.broker_day }
}
