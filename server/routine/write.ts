import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { CreateCardInputSchema } from '../../shared/schemas/card-input.ts'
import type { DayRoutineRow, FinishInput, RoutineWriteAnswer } from '../../shared/schemas/day-routine.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { finishDecision, noTradeDecision } from '../domain/routine/rules.ts'
import { createCardNow } from '../http/card-write-routes.ts'
import { confirmPrepOnce, finishOnce, getDayRoutine, linkNoTradeOnce } from '../repository/day-routines.ts'

/**
 * **«آیین پیش‌بازار»'s three writes, each in one transaction** (SMB7-C, S2, S3) — the rules are
 * `server/domain/routine/rules.ts`'s (pure), the SQL `server/repository/day-routines.ts`'s; here they are applied
 * together, the read and the write in the same transaction, so a second press can never slip between them. The clock is
 * the caller's. Like `server/prep/import.ts`, this sits between the routes and the repository: a domain module of this
 * journal never holds a connection (CLAUDE.md rule 8).
 *
 * The routes have already judged the account and the day (`routineRefusal`); «تأیید پرپ» from the card is the prep
 * route's, on the run's own broker day.
 */
const mustRead = (db: Db, accountId: string, day: string): DayRoutineRow => {
  const row = getDayRoutine(db, accountId, day)
  if (row === null) throw new Error(`the routine of ${day} was written and cannot be read back`)
  return row
}

/** «تأیید پرپ» — on the card, or as the flow's structure step: the day's one press, once (S2). */
export function confirmPrep(db: Db, accountId: string, brokerDay: string, at: Date): RoutineWriteAnswer {
  return db.transaction((): RoutineWriteAnswer => {
    const written = confirmPrepOnce(db, accountId, brokerDay, nowIsoWithOffset(at))
    return { outcome: written ? 'WRITTEN' : 'ALREADY', row: mustRead(db, accountId, brokerDay) }
  })()
}

export interface NoTradeDeps {
  readonly now: () => Date
  readonly newId: () => string
}

/**
 * **His No-Trade line, as a #note on the day — exactly once** (S3). A day holding its note answers ALREADY with the same
 * row and writes no second card; otherwise the note and its link go in together, or neither does.
 */
export function writeNoTrade(db: Db, deps: NoTradeDeps, accountId: string, day: string, body: string): RoutineWriteAnswer {
  return db.transaction((): RoutineWriteAnswer => {
    const kept = getDayRoutine(db, accountId, day)
    if (kept !== null && noTradeDecision(kept) === 'ALREADY') return { outcome: 'ALREADY', row: kept }
    const input = CreateCardInputSchema.parse({ account_id: accountId, kind: CARD_KINDS.NOTE.id, day, body })
    const card = createCardNow(db, input, nowIsoWithOffset(deps.now()), deps.now, deps.newId)
    if (!linkNoTradeOnce(db, accountId, day, card.id)) throw new Error(`the No-Trade line of ${day} was linked twice`)
    return { outcome: 'WRITTEN', row: mustRead(db, accountId, day) }
  })()
}

export type FinishAnswer = RoutineWriteAnswer | { readonly outcome: 'NO_TRADE_LINE' }

/** **The flow's last step — once, and only after the No-Trade line** (S3): a finished day keeps its row as it was. */
export function finishRoutine(db: Db, accountId: string, day: string, input: FinishInput, at: Date): FinishAnswer {
  return db.transaction((): FinishAnswer => {
    const kept = getDayRoutine(db, accountId, day)
    const decision = finishDecision(kept)
    if (decision === 'NO_TRADE_LINE') return { outcome: 'NO_TRADE_LINE' }
    if (decision === 'ALREADY' && kept !== null) return { outcome: 'ALREADY', row: kept }
    if (!finishOnce(db, accountId, day, nowIsoWithOffset(at), input.skipped_steps, input.strength)) throw new Error(`the routine of ${day} could not be finished`)
    return { outcome: 'WRITTEN', row: mustRead(db, accountId, day) }
  })()
}
