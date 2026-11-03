import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { attachLinkWrite, attachRefusal, detachLinkClear, type AttachRefusal } from '../../shared/attach/rules.ts'
import { placedByItsLink } from '../../shared/card-kinds/attach.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { attachmentChain, setAttachedTo } from '../repository/card-attachments.ts'
import { linkTradeToPlan } from '../repository/card-link.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import * as cards from '../repository/cards.ts'

/**
 * **One card drawn under an older one, and back out** (LIVE-1 AMENDMENT A, owner's rulings of 2026-11-02 14:39/14:42).
 * Mounted inside `cardWriteRoutes` (`app.ts` is at its ceiling), so the paths are `/api/cards/:id/attachment`.
 *
 * - `PUT` — his drop: refused with its reason unless `attachRefusal` allows it (upward only, one account and day, no
 *   loop, a #live never moved); then, in one transaction, the link the two kinds share is set by its own writer — a
 *   plan's analysis through `updateCard`, a trade's plan through `linkTradeToPlan`, each a line of the history by him
 *   («دستی») — and the card is drawn under the other. Nothing else is written.
 * - `DELETE` — his detach: the nesting goes, and with it a link his drop may set and clear (a plan's analysis) while it
 *   still names that card; a trade's plan stays — write-once (11c′). The client's fifteen seconds put it back with a PUT.
 */
const notFound = { error: 'not found' } as const
const AttachSchema = z.strictObject({ parent_id: IdSchema })

const refused = (refusal: AttachRefusal) => ({ error: `this card cannot be drawn under that one: ${refusal}`, refusal }) as const

export function attachRoutes({ db, now }: { db: Db; now: () => Date }) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    .put('/cards/:id/attachment', zValidator('json', AttachSchema), (c) => {
      const child = cards.getCard(db, c.req.param('id'))
      const parent = cards.getCard(db, c.req.valid('json').parent_id)
      if (child === null || parent === null) return c.json(notFound, 404)
      const refusal = attachRefusal(child, parent, attachmentChain(db, parent.id))
      if (refusal !== null) return c.json(refused(refusal), 409)

      const link = attachLinkWrite(child, parent)
      db.transaction(() => {
        if (link?.field === 'drawnFrom') cards.updateCard(db, link.cardId, { analysis_card_id: link.value }, stamp(), BY_OWNER)
        if (link?.field === 'linkedFrom') linkTradeToPlan(db, link.cardId, link.value, stamp(), BY_OWNER)
        setAttachedTo(db, child.id, parent.id)
      })()
      return c.json({ child: cards.getCard(db, child.id), parent: cards.getCard(db, parent.id) })
    })

    .delete('/cards/:id/attachment', (c) => {
      const child = cards.getCard(db, c.req.param('id'))
      const parentId = child === null ? null : child.attached_to_card_id
      if (child === null || parentId === null) return c.json(notFound, 404)
      if (placedByItsLink(child.kind)) return c.json(refused('PLACED_BY_LINK'), 409)
      const parent = cards.getCard(db, parentId)
      const clear = parent === null ? null : detachLinkClear(child, parent)
      db.transaction(() => {
        if (clear?.field === 'drawnFrom') cards.updateCard(db, clear.cardId, { analysis_card_id: null }, stamp(), BY_OWNER)
        setAttachedTo(db, child.id, null)
      })()
      return c.json({ child: cards.getCard(db, child.id), parent_id: parentId })
    })
}
