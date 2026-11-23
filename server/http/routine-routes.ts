import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { clockBasis } from '../../shared/clock-history.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { FinishInputSchema, NoTradeInputSchema, type DayRoutineView } from '../../shared/schemas/day-routine.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { NO_TRADE_LINE_MISSING, routineDeadline, routineRefusal } from '../domain/routine/rules.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getDayRoutine } from '../repository/day-routines.ts'
import { finishRoutine, writeNoTrade } from '../routine/write.ts'
import { headerCallVerdict } from './account-broker-day.ts'

/**
 * **«آیین پیش‌بازار» — the day's routine row, read and written** (SMB7-C, S2–S5). A journal read and journal writes:
 * nothing here reaches MetaTrader, and nothing here is a gate — no other route reads the row to allow or refuse.
 *
 * - `GET  …/accounts/:id/days/:day`            the day's row (or none) and whether the day takes the routine at all —
 *                                              only the current broker day does, by the rule CTX-1 and the mood share
 *                                              (`headerCallVerdict`); never the simulator's accounts
 * - `POST …/accounts/:id/days/:day/no-trade`   his No-Trade line as a #note on the day, with its link — exactly once:
 *                                              201 when written, 200 with the same row when the day already holds it
 * - `POST …/accounts/:id/days/:day/finish`     the flow's last step — once, and only after the No-Trade line (409
 *                                              otherwise); a finished day answers 200 with its row as it was
 *
 * «تأیید پرپ» is the prep card's route (`prep-routes.ts`), which writes the same row. An archived account takes none of
 * it (404); a day that takes no routine is refused with its reason (409). The instants are the server's clock.
 */
export const ROUTINE_PATH = '/api/routine'

const Params = z.strictObject({ id: IdSchema, day: LocalDaySchema })

export function routineRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const accountOf = (id: string): Account | null => {
    const account = getAccount(db, id)
    return account === null || account.archived_at !== null ? null : account
  }
  const refusalOf = (account: Account, day: string, instant: Date) => routineRefusal(account, headerCallVerdict(db, account, day, instant))
  /** The account's last measured broker offset — the one every broker day is read by (D-389); none with no login. */
  const offsetOf = (account: Account): number | undefined =>
    account.mt5_account_number === null ? undefined : clockBasis(listOffsetsFor(db, account.id, account.mt5_account_number), null)?.storedFrom?.offset_minutes

  return new Hono()
    .get('/accounts/:id/days/:day', zValidator('param', Params), (c) => {
      const { id, day } = c.req.valid('param')
      const account = accountOf(id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const refused = refusalOf(account, day, now())
      // The offer's 10:30 as an instant (UX-11 item 20, D-1081): read so it can go quiet once it has passed.
      const deadline_at = refused === null ? routineDeadline(day, offsetOf(account)) : null
      const view: DayRoutineView = { day, refused, row: getDayRoutine(db, account.id, day), deadline_at }
      return c.json(view)
    })
    .post('/accounts/:id/days/:day/no-trade', zValidator('param', Params), zValidator('json', NoTradeInputSchema), (c) => {
      const { id, day } = c.req.valid('param')
      const account = accountOf(id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const refused = refusalOf(account, day, now())
      if (refused !== null) return c.json({ refused }, 409)
      const answer = writeNoTrade(db, { now, newId }, account.id, day, c.req.valid('json').body)
      return c.json(answer, answer.outcome === 'WRITTEN' ? 201 : 200)
    })
    .post('/accounts/:id/days/:day/finish', zValidator('param', Params), zValidator('json', FinishInputSchema), (c) => {
      const { id, day } = c.req.valid('param')
      const account = accountOf(id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      const refused = refusalOf(account, day, instant)
      if (refused !== null) return c.json({ refused }, 409)
      const answer = finishRoutine(db, account.id, day, c.req.valid('json'), instant)
      if (answer.outcome === 'NO_TRADE_LINE') return c.json({ error: NO_TRADE_LINE_MISSING }, 409)
      return c.json(answer)
    })
}

/** The routes' type, for the client's typed calls (`client/features/routine/api.ts`). */
export type RoutineAppType = ReturnType<typeof routineRoutes>
