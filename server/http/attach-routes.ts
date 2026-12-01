import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { detachLinkClear } from '../../shared/attach/rules.ts'
import { placedByItsLink } from '../../shared/card-kinds/attach.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { setAttachedTo } from '../repository/card-attachments.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import * as cards from '../repository/cards.ts'
import { attachUnder, refusedBody, UnderRefused } from './attach-under.ts'

/**
 * **One card drawn under an older one, and back out** (LIVE-1 AMENDMENT A, owner's rulings of 2026-11-02 14:39/14:42).
 * Mounted inside `cardWriteRoutes` (`app.ts` is at its ceiling), so the paths are `/api/cards/:id/attachment`.
 *
 * - `PUT` — his drop: refused with its reason unless `attachRefusal` allows it (upward only, one account and day, no
 *   loop, a #live never moved); then, in one transaction, the link the two kinds share is set by its own writer — a
 *   plan's analysis through `updateCard`, a trade's plan through `linkTradeToPlan`, each a line of the history by him
 *   («دستی») — and the card is drawn under the other: `attachUnder`, the one sequence. Nothing else is written.
 * - `DELETE` — his detach: the nesting goes, and with it a link his drop may set and clear (a plan's analysis) while it
 *   still names that card; a trade's plan stays — write-once (11c′). The client's fifteen seconds put it back with a PUT.
 */
const notFound = { error: 'not found' } as const
const AttachSchema = z.strictObject({ parent_id: IdSchema })

export function attachRoutes({ db, now }: { db: Db; now: () => Date }) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    .put('/cards/:id/attachment', zValidator('json', AttachSchema), (c) => {
      const child = cards.getCard(db, c.req.param('id'))
      const parent = cards.getCard(db, c.req.valid('json').parent_id)
      if (child === null || parent === null) return c.json(notFound, 404)
      try {
        db.transaction(() => { attachUnder(db, child.id, parent.id, stamp()) })()
      } catch (cause: unknown) {
        if (cause instanceof UnderRefused) return c.json(refusedBody(cause.refusal), 409)
        throw cause
      }
      return c.json({ child: cards.getCard(db, child.id), parent: cards.getCard(db, parent.id) })
    })

    .delete('/cards/:id/attachment', (c) => {
      const child = cards.getCard(db, c.req.param('id'))
      const parentId = child === null ? null : child.attached_to_card_id
      if (child === null || parentId === null) return c.json(notFound, 404)
      if (placedByItsLink(child.kind)) return c.json(refusedBody('PLACED_BY_LINK'), 409)
      const parent = cards.getCard(db, parentId)
      const clear = parent === null ? null : detachLinkClear(child, parent)
      db.transaction(() => {
        if (clear?.field === 'drawnFrom') cards.updateCard(db, clear.cardId, { analysis_card_id: null }, stamp(), BY_OWNER)
        setAttachedTo(db, child.id, null)
      })()
      return c.json({ child: cards.getCard(db, child.id), parent_id: parentId })
    })
}
