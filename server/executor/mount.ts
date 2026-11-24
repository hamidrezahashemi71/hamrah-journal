import { randomBytes } from 'node:crypto'

import type { Hono } from 'hono'

import type { Dealt } from '../../shared/plan-lapse.ts'
import type { Db } from '../db/connection.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { EXECUTOR_PATH, executorRoutes } from '../http/executor-routes.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { EndsMark, JudgedDay } from '../live/judged-day.ts'
import { endsMarkOf } from '../repository/executor-orders.ts'
import { answering, dealtOfJudged } from './day-facts.ts'
import { createExecFiles, execFolder } from './exec-files.ts'
import { createExecutorPass, type ExecutorPass } from './pass.ts'
import type { CancelNoticeDoor } from './refused-notice.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **The plan executor, wired** (EXEC-1) — beside the live guard in `server/live/mount.ts`, which calls this and hands
 * the guard's judgings on (`onJudged`). The latest judging of each account is kept in memory and nowhere else: it is
 * what the send gates and E-6 read, and a restart simply waits one tick for the next.
 */
export interface ExecutorWiring extends ExecutorJudgings {
  readonly pass: ExecutorPass
}

/**
 * **The guard's judgings, as the executor keeps and lends them** (EXEC-1, D-709; DEALS-1, D-1048) — one composition,
 * `mountExecutor`'s and the tests'.
 */
export interface ExecutorJudgings {
  readonly onJudged: (judged: JudgedDay) => void
  /** The account's latest judging — its deals read no read for the readers once an order has ended since (`answering`). */
  readonly judgedOf: (accountId: string) => JudgedDay | null
  /**
   * The `ORDER:<n>` of every deal the account's latest judging holds — what S7 reads as "filled, whatever its row says"
   * (D-1013, M-B) — and when it was read, lent to the lapse rule (D-1030). **Null when not known**: no judging yet (the
   * first tick after a start), one whose deals read failed — never an empty set standing for "none" (reviewer's M1) — or
   * one read before an order's end (DEALS-1).
   */
  readonly dealtOf: (accountId: string) => Dealt | null
  /** The account's ended orders (`endsMarkOf`) — lent to the guard, whose deals read is asked again after each (DEALS-1). */
  readonly endsOf: (accountId: string) => EndsMark
}

export function executorJudgings(db: Db): ExecutorJudgings {
  const judged = new Map<string, JudgedDay>()
  const judgedOf = (accountId: string): JudgedDay | null => answering(judged.get(accountId) ?? null, endsMarkOf(db, accountId))
  return {
    onJudged: (day) => judged.set(day.accountId, day),
    judgedOf,
    dealtOf: (accountId) => dealtOfJudged(judgedOf(accountId)),
    endsOf: (accountId) => endsMarkOf(db, accountId),
  }
}

export function mountExecutor({ app, db, env, secretsRoot, quotes, instance, calendar, commissionFree = false, notice }: {
  app: Hono; db: Db; env: NodeJS.ProcessEnv; secretsRoot: string; quotes: QuoteSource; instance: JournalInstance; calendar: CalendarSource; commissionFree?: boolean | undefined
  /** The desktop door, for a refused cancel's window (EXEC-CANCEL-1, D-1090); none in a test that mounts no tips. */
  notice?: CancelNoticeDoor | undefined
}): ExecutorWiring {
  const judgings = executorJudgings(db)
  const deps = {
    db,
    files: createExecFiles(execFolder(env)),
    token: createExecutorTokenStore(secretsRoot),
    judgedOf: judgings.judgedOf,
    now: () => new Date(),
    randomBytes: (size: number) => randomBytes(size),
    // The simulator's broker charges nothing (D-747); his journal knows a commission only from a deal.
    commissionFallback: commissionFree ? { paid_minor: 0, volume_lots_hundredths: 100 } : null,
    // A price cancel's Bid (UX-10C) — the calculator's source; the simulator is never offered one (scope-warden).
    quotes,
    instance,
    // The news windows an order's life may cross, said in the send dialog (UX-11A2 item 6) — the guard's own calendar.
    calendar,
    // A refused cancel's desktop window (EXEC-CANCEL-1): the journal's one door, handed in — never imported.
    notice,
  }
  app.route(EXECUTOR_PATH, executorRoutes(deps))
  return { pass: createExecutorPass(deps), ...judgings }
}
