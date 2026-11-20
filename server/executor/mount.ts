import { randomBytes } from 'node:crypto'

import type { Hono } from 'hono'

import type { Dealt } from '../../shared/plan-lapse.ts'
import type { Db } from '../db/connection.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { EXECUTOR_PATH, executorRoutes } from '../http/executor-routes.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createExecFiles, execFolder } from './exec-files.ts'
import { createExecutorPass, type ExecutorPass } from './pass.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **The plan executor, wired** (EXEC-1) — beside the live guard in `server/live/mount.ts`, which calls this and hands
 * the guard's judgings on (`onJudged`). The latest judging of each account is kept in memory and nowhere else: it is
 * what the send gates and E-6 read, and a restart simply waits one tick for the next.
 */
export interface ExecutorWiring {
  readonly pass: ExecutorPass
  readonly onJudged: (judged: JudgedDay) => void
  /**
   * The `ORDER:<n>` of every deal the account's latest judging holds — what S7 reads as "filled, whatever its row says"
   * (D-1013, M-B) — and when it was read, lent to the lapse rule (D-1030). **Null when not known**: no judging yet (the
   * first tick after a start), or one whose deals read failed — never an empty set standing for "none" (reviewer's M1).
   */
  readonly dealtOf: (accountId: string) => Dealt | null
}

export function mountExecutor({ app, db, env, secretsRoot, quotes, instance, calendar, commissionFree = false }: {
  app: Hono; db: Db; env: NodeJS.ProcessEnv; secretsRoot: string; quotes: QuoteSource; instance: JournalInstance; calendar: CalendarSource; commissionFree?: boolean | undefined
}): ExecutorWiring {
  const judged = new Map<string, JudgedDay>()
  const deps = {
    db,
    files: createExecFiles(execFolder(env)),
    token: createExecutorTokenStore(secretsRoot),
    judgedOf: (accountId: string) => judged.get(accountId) ?? null,
    now: () => new Date(),
    randomBytes: (size: number) => randomBytes(size),
    // The simulator's broker charges nothing (D-747); his journal knows a commission only from a deal.
    commissionFallback: commissionFree ? { paid_minor: 0, volume_lots_hundredths: 100 } : null,
    // A price cancel's Bid (UX-10C) — the calculator's source; the simulator is never offered one (scope-warden).
    quotes,
    instance,
    // The news windows an order's life may cross, said in the send dialog (UX-11A2 item 6) — the guard's own calendar.
    calendar,
  }
  app.route(EXECUTOR_PATH, executorRoutes(deps))
  return {
    pass: createExecutorPass(deps),
    onJudged: (day) => judged.set(day.accountId, day),
    dealtOf: (accountId) => {
      const day = judged.get(accountId)
      if (day?.dealsRead !== true) return null
      return { tickets: new Set(day.deals.map((deal) => `ORDER:${String(deal.order)}`)), atMs: day.atMs }
    },
  }
}
