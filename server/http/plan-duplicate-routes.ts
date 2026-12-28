import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { DuplicateInputSchema } from '../../shared/schemas/plan-duplicate.ts'
import { refusedBody, UnderRefused } from './attach-under.ts'
import { alternativeFilledOf, ownOrdersKeyOf } from './own-orders-door.ts'
import { duplicatePlan, offerOf, type DuplicateDeps } from './plan-duplicate.ts'

/**
 * **«تکثیر»** (PLAN-DUP-1, D-1116) — `GET /api/cards/:id/duplicate` says whether it is offered, `POST` makes it: 201 with the
 * new card as it stands, drawn where it is; 409 `{ why }` when it is not offered, judged again in the same step as the write;
 * 404 for a card that is not there, or of a kind that is not duplicated; 400 in a sentence for what the journal refuses to
 * write. A refused attach — judged before the write, so a race at most — is the attach's own 409. Its undo is the card's
 * ordinary delete.
 */
const notFound = { error: 'not found' } as const

export function planDuplicateRoutes(deps: Omit<DuplicateDeps, 'ownOrdersKey' | 'alternativeFilled'>) {
  const full: DuplicateDeps = { ...deps, ownOrdersKey: (planId) => ownOrdersKeyOf(deps.db, planId), alternativeFilled: (planId) => alternativeFilledOf(deps.db, planId) }
  return new Hono()
    .get('/cards/:id/duplicate', (c) => {
      const offer = offerOf(full, c.req.param('id'))
      return offer === null ? c.json(notFound, 404) : c.json(offer)
    })
    .post('/cards/:id/duplicate', zValidator('json', DuplicateInputSchema), (c) => {
      let made: ReturnType<typeof duplicatePlan>
      try {
        made = duplicatePlan(full, c.req.param('id'), c.req.valid('json'))
      } catch (cause: unknown) {
        if (cause instanceof UnderRefused) return c.json(refusedBody(cause.refusal), 409)
        throw cause
      }
      if ('card' in made) return c.json(made.card, 201)
      if (made.refused === 'not-found') return c.json(notFound, 404)
      return c.json({ error: 'this plan is not duplicated now', why: made.refused }, 409)
    })
}
