import { pauseEndOf } from '../../shared/day-pause/rule.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DayEnd } from '../../shared/schemas/day-end.ts'
import type { DayPause, DayPauseChoice } from '../../shared/schemas/day-pause.ts'
import type { Db } from '../db/connection.ts'
import { addDayEnd, getDayEnd } from '../repository/day-ends.ts'
import { addPause, endPause, isPauseOverlap, listPausesBetween, pauseInForceAt } from '../repository/day-pauses.ts'
import { dayEdgeOf } from './account-broker-day.ts'

/**
 * **«مکث», set and ended** (PAUSE-1, D-1119) — the sequences behind the day-mood sub-app's two routes and the stop's one
 * line. Each is ONE synchronous transaction on ONE instant, read once by the route: the day, the end, the read of the pause
 * in force and the write cannot disagree, and nothing is awaited between them. A pause touches no order: nothing here
 * reaches the executor or MetaTrader.
 */

export type PauseStarted =
  | { readonly pause: DayPause }
  | { readonly refused: 'NO_CLOCK' | 'DAY_ENDED' | 'NOT_LATER' | 'PAST_DAY_END' }
  | { readonly refused: 'PAUSED'; readonly pause: DayPause }

/**
 * **A pause, by his choice** — refused, writing nothing, with no measured clock (no day to name), on a day he ended, while a
 * pause is in force (answered with it), or for an end not after now or not before the trading day's end. A clock stepped back
 * over a stored pause meets the table's own refusal: caught and answered `PAUSED` with that pause, never a 500.
 */
export function startPause(db: Db, account: Account, choice: DayPauseChoice, instant: Date, newId: () => string): PauseStarted {
  const edge = dayEdgeOf(db, account, instant)
  if (edge === null) return { refused: 'NO_CLOCK' }
  const at = instant.toISOString()
  return db.transaction((): PauseStarted => {
    if (getDayEnd(db, account.id, edge.day) !== null) return { refused: 'DAY_ENDED' }
    const inForce = pauseInForceAt(db, account.id, at)
    if (inForce !== null) return { refused: 'PAUSED', pause: inForce }
    const end = pauseEndOf(choice, instant.getTime(), edge)
    if ('refused' in end) return end
    const row: DayPause = { id: newId(), account_id: account.id, broker_day: edge.day, paused_at: at, span: end.span, ends_at: new Date(end.ends_ms).toISOString(), ended_at: null, ended_by: null }
    try {
      return { pause: addPause(db, row) }
    } catch (cause: unknown) {
      const met = isPauseOverlap(cause) ? listPausesBetween(db, account.id, row.paused_at, row.ends_at)[0] : undefined
      if (met === undefined) throw cause
      return { refused: 'PAUSED', pause: met }
    }
  })()
}

/** **His play** — the pause in force ended now (`OWNER`); none in force (its time passed, or another tab ended it): `NOT_PAUSED`, nothing written. */
export function resumePause(db: Db, account: Account, instant: Date): { readonly ended: DayPause } | { readonly refused: 'NOT_PAUSED' } {
  const at = instant.toISOString()
  return db.transaction(() => {
    const inForce = pauseInForceAt(db, account.id, at)
    if (inForce === null || !endPause(db, inForce.id, at, 'OWNER')) return { refused: 'NOT_PAUSED' } as const
    return { ended: { ...inForce, ended_at: at, ended_by: 'OWNER' } } as const
  })()
}

/**
 * **«پایان روز» written, and the pause in force ended by it** — `DAY_END`, at the stop's own instant (`ended_at`), inside the
 * caller's transaction. Only the branch that WRITES the day's end calls it: a second press answers the end already there and
 * writes nothing. A pause his play already cut short at a LATER instant (the stop's clock stepped back) keeps its end — it
 * ended then — and the day's end is written all the same (data-integrity-reviewer, 2026-12-02: it was a 500, and E-6 stood
 * still until the clock passed his play). Otherwise a pause that cannot be ended throws, so no day's end is written without
 * it — an invariant the in-force read in this same transaction keeps.
 */
export function addDayEndEndingPause(db: Db, end: DayEnd): DayEnd {
  const written = addDayEnd(db, end)
  const inForce = pauseInForceAt(db, end.account_id, end.ended_at)
  if (inForce === null || inForce.ended_at !== null) return written
  if (!endPause(db, inForce.id, end.ended_at, 'DAY_END')) throw new Error(`the pause ${inForce.id} in force at the day's end was not ended`)
  return written
}

/** The day's end today, or a second press's answer — `getDayEnd ?? addDayEndEndingPause`, the stop's whole write. */
export function endTheDay(db: Db, account: Account, day: string, end: Omit<DayEnd, 'account_id' | 'broker_day'>): DayEnd {
  return db.transaction(() => getDayEnd(db, account.id, day) ?? addDayEndEndingPause(db, { ...end, account_id: account.id, broker_day: day }))()
}
