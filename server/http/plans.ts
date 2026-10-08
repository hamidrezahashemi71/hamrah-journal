import { Hono } from 'hono'

import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import * as accounts from '../repository/accounts.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { reopenPlan, withdrawPlan } from '../repository/plan-closures.ts'

/**
 * **The plans still working, and the plans he withdrew** (day 23B-5, D-359). The open-plans read moved here from
 * `app.ts` when that file reached its ceiling, beside the two routes that change what it answers.
 *
 * A refusal (`ClosureRefused`, a `WriteRefused`) is the app's 400 with its sentence — a plan holding a ticket, already
 * closed, recorded, or a broker closure he asked to reopen. A withdrawal is reversible, so it is not a destructive
 * action and asks no confirmation (rule 6): "Reopen" is its undo.
 */
const notFound = { error: 'not found' } as const

export function planRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  return new Hono()
    /**
     * The plans no trade has been recorded from yet and no closure holds — derived by a join, never a status column
     * (Part 2 §9). Account-wide rather than per day: a plan written before the open is still open when the day moves on.
     */
    .get('/accounts/:id/open-plans', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      return c.json(listOpenPlans(db, account.id))
    })

    /** "I withdrew this plan" (spec §6): a closure of his own, at the moment he says so. */
    .post('/cards/:id/withdrawal', (c) => {
      const closure = withdrawPlan(db, c.req.param('id'), { id: newId(), at: nowIsoWithOffset(now()) })
      return c.json(closure, 201)
    })

    /** "Reopen": his withdrawal undone. A broker closure is evidence and is refused. */
    .delete('/cards/:id/withdrawal', (c) => {
      reopenPlan(db, c.req.param('id'))
      return c.body(null, 204)
    })
}
