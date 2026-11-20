import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { HAND_HOLD_REFUSALS, holdPlanByHand, releasePlanHold } from '../plan-lapse/hand-holds.ts'
import type { EditHolds } from '../plan-lapse/holds.ts'

/**
 * **The holds on a plan's closing by itself** (UX-11A2, item 14 (iv) and the reviewer's M4; D-1037) — `/api/plan-lapse`.
 * His screen's ping while the plan's edit form or send dialog is open (held in memory, `holds.ts`), and his «دستی گذاشتم»
 * / «برداشتن» on a plan he placed by hand (`plan_hand_holds`, 0078). A refusal is the server's sentence (409).
 */
const id = zValidator('param', z.strictObject({ id: IdSchema }))

export function planLapseRoutes({ db, holds, now }: { readonly db: Db; readonly holds: EditHolds; readonly now: () => Date }) {
  return new Hono()
    /** The plan is in front of him now — answered with nothing; a ping for a card that is no plan holds nothing the pass reads. */
    .post('/:id/hold', id, (c) => {
      holds.touch(c.req.valid('param').id)
      return c.body(null, 204)
    })

    .post('/:id/hand-hold', id, (c) => {
      const answer = holdPlanByHand(db, c.req.valid('param').id, now().toISOString())
      if (answer === 'held') return c.json({ held: true as const })
      return c.json({ error: HAND_HOLD_REFUSALS[answer] }, answer === 'not-found' ? 404 : 409)
    })

    .delete('/:id/hand-hold', id, (c) => {
      const answer = releasePlanHold(db, c.req.valid('param').id, now().toISOString())
      return answer === 'released' ? c.json({ held: false as const }) : c.json({ error: HAND_HOLD_REFUSALS[answer] }, 409)
    })
}

export const PLAN_LAPSE_PATH = '/api/plan-lapse'
export type PlanLapseAppType = ReturnType<typeof planLapseRoutes>
