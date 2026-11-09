import { brokerDayOfUnix, brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { prepOpensMorning } from '../../shared/prep/morning.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { chartNameOf } from '../domain/prep/card-body.ts'
import type { PrepPackLevel } from '../domain/ai/morning-prep.ts'
import { findPrepRun, listPrepLevels, listPrepRunsOfDay } from '../repository/prep.ts'

/**
 * **The account's prep card is up, and the broker's clock is before 10:30** (PREP-1, R3, D-943) — the AI gate's
 * `prepMorning`, read at every judging. On the account's measured broker clock, as every broker day is (D-389); an
 * account with no login, or a clock never measured, has no broker morning to open.
 */
export function prepMorningOf(db: Db, account: Account, at: Date): boolean {
  if (account.mt5_account_number === null) return false
  const offset = clockBasis(listOffsetsFor(db, account.id, account.mt5_account_number), null)?.storedFrom?.offset_minutes
  if (offset === undefined) return false
  const broker = brokerNowUnix(at, offset)
  const minute = Math.floor((broker - brokerDayStart(broker)) / 60)
  return prepOpensMorning(minute, listPrepRunsOfDay(db, account.id, brokerDayOfUnix(broker)).some((run) => run.card_id !== null))
}

/** The day's prep levels for the morning pack — the run of the pack's own symbol, every kind, as the card names them. */
export function prepPackOf(db: Db, accountId: string, brokerDay: string, symbol: string): PrepPackLevel[] {
  const run = findPrepRun(db, accountId, brokerDay, symbol)
  return run === null ? [] : listPrepLevels(db, run.id).map((level) => ({ name: chartNameOf(level.kind), price_scaled: level.price_scaled, touches_48h: level.touches_48h }))
}
