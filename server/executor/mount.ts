import { randomBytes } from 'node:crypto'

import type { Hono } from 'hono'

import type { DayGate } from '../../shared/live-guard/status.ts'
import type { Dealt } from '../../shared/plan-lapse.ts'
import type { Db } from '../db/connection.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { EXECUTOR_PATH, executorRoutes } from '../http/executor-routes.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { EndsMark, JudgedDay } from '../live/judged-day.ts'
import { endsMarkOf } from '../repository/executor-orders.ts'
import { countDecisions } from '../repository/executor-settles.ts'
import { answering, dealtOfJudged } from './day-facts.ts'
import { dayGateOf } from './day-reason.ts'
import { createDueReads, type DueReads } from './due-reads.ts'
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
  /**
   * The account’s ended orders and its decisions, counted — lent to the guard, whose deals read is asked again after each —
   * and the due moments that have come (EXEC-SENT-1): one more read for each. A due moment is no end: `judgedOf` reads on.
   */
  readonly endsOf: (accountId: string) => EndsMark
  /**
   * **Whether the day is stopped, as E-6 reads it now** (GUARD-READ-1, D-1147) — lent to the guard's status, the page's one
   * source of "stopped": `dayGateOf` (`day-reason.ts`), read only, over the latest judging this keeps. Writes nothing.
   */
  readonly dayGateOf: (accountId: string, now: Date) => DayGate | null
}

export function executorJudgings(db: Db, due: Pick<DueReads, 'of'> | null = null): ExecutorJudgings {
  const judged = new Map<string, JudgedDay>()
  // An adoption takes a row OUT of the ended ones (REFUSED → PLACED), so their number alone could come back to an earlier
  // key with the end after it, on a clock stepped back (data-integrity-reviewer's m1). Each decision counts two beside them:
  // whatever a decision does to the row — out, in, neither — the count rises, by every end and every decision, until a
  // restore replaces the rows whole.
  const ends = (accountId: string): EndsMark => {
    const mark = endsMarkOf(db, accountId)
    return { ...mark, count: mark.count + 2 * countDecisions(db, accountId) }
  }
  const judgedOf = (accountId: string): JudgedDay | null => answering(judged.get(accountId) ?? null, ends(accountId))
  return {
    onJudged: (day) => judged.set(day.accountId, day),
    judgedOf,
    dealtOf: (accountId) => dealtOfJudged(judgedOf(accountId)),
    endsOf: (accountId) => ({ ...ends(accountId), due: due?.of(accountId) ?? 0 }),
    dayGateOf: (accountId, now) => dayGateOf({ db, judgedOf }, accountId, now),
  }
}

export function mountExecutor({ app, db, env, secretsRoot, quotes, terminal, instance, calendar, commissionFree = false, notice }: {
  app: Hono; db: Db; env: NodeJS.ProcessEnv; secretsRoot: string; quotes: QuoteSource; instance: JournalInstance; calendar: CalendarSource; commissionFree?: boolean | undefined
  /** MetaTrader's pending orders and positions, read at every press (RISK-FRAME-1 session 2, D-1209) — the guard's own connector. */
  terminal: Pick<TerminalSource, 'read'>
  /** The desktop door, for a refused cancel's window (EXEC-CANCEL-1, D-1090); none in a test that mounts no tips. */
  notice?: CancelNoticeDoor | undefined
}): ExecutorWiring {
  const due = createDueReads() // in memory: a restart reads at its first tick anyway
  const judgings = executorJudgings(db, due)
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
    // What MetaTrader holds waiting, read at each press for S4, S5 and S10 (D-1209) — required: there is no send without it.
    terminal,
    instance,
    // The news windows an order's life may cross, said in the send dialog (UX-11A2 item 6) — the guard's own calendar.
    calendar,
    // A refused cancel's desktop window (EXEC-CANCEL-1): the journal's one door, handed in — never imported.
    notice,
    // The settle pass counts its due moments here; the guard reads the count through `endsOf` (EXEC-SENT-1).
    due,
  }
  app.route(EXECUTOR_PATH, executorRoutes(deps))
  return { pass: createExecutorPass(deps), ...judgings }
}
