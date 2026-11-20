import type { Hono } from 'hono'

import type { Dealt } from '../../shared/plan-lapse.ts'
import type { Db } from '../db/connection.ts'
import { PLAN_LAPSE_PATH, planLapseRoutes } from '../http/plan-lapse-routes.ts'
import { createEditHolds } from './holds.ts'
import { createLapsePass, planLapseEnabled, type LapsePass } from './pass.ts'

/**
 * **The lapse rule, wired** (UX-11 item 14, D-1030; its holds, UX-11A2, D-1037): the routes of its two holds — always, so
 * his press works in every run — and the pass, which reads the editing holds, only where the rule is on (off in test runs,
 * `HAMRAH_PLAN_LAPSE=off`). Null: no pass to run.
 */
export function mountPlanLapse({ app, db, env, newId, dealtOf }: {
  readonly app: Hono; readonly db: Db; readonly env: NodeJS.ProcessEnv; readonly newId: () => string; readonly dealtOf: (accountId: string) => Dealt | null
}): LapsePass | null {
  const holds = createEditHolds()
  app.route(PLAN_LAPSE_PATH, planLapseRoutes({ db, holds, now: () => new Date() }))
  return planLapseEnabled(env) ? createLapsePass({ db, newId, dealtOf, editHeld: (cardId) => holds.held(cardId) }) : null
}
