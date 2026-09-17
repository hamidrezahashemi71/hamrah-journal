import { Hono } from 'hono'

import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import * as accounts from '../repository/accounts.ts'
import { deleteCard, listDeletedCardsByDay, restoreCard } from '../repository/deleted-cards.ts'

/**
 * Deleting a card and taking it back (14e, D-218), mounted at `/api` by `app.ts`.
 *
 * Its own file for D-215's reason: `app.ts` sits at its line ceiling, and the delete route moved here with the two
 * new ones so the three halves of one feature are read together. Writes here **do** take the day's automatic
 * backup — they change the journal like any other, and `app.ts`' middleware sees every path it mounts.
 */

export interface DeletedCardRouteDeps {
  db: Db
  now: () => Date
}

const notFound = { error: 'not found' } as const

export function deletedCardRoutes({ db, now }: DeletedCardRouteDeps) {
  return new Hono()
    /**
     * Mark a card deleted. It answers with the image count its confirmation stated — every one of those images is
     * still on disk. A card already deleted is a 404, like one that never existed.
     */
    .delete('/cards/:id', (c) => {
      const images = deleteCard(db, c.req.param('id'), nowIsoWithOffset(now()))
      return images === null ? c.json(notFound, 404) : c.json({ images })
    })

    /** Put a deleted card back as it was. A card that is not deleted is a 404: there is nothing to restore. */
    .post('/cards/:id/restore', (c) => {
      const card = restoreCard(db, c.req.param('id'))
      return card === null ? c.json(notFound, 404) : c.json(card)
    })

    /** A day's deleted cards — the way back to one deleted on another day, shown where it was (§3). */
    .get('/accounts/:id/days/:day/deleted', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      return c.json(listDeletedCardsByDay(db, account.id, c.req.param('day')))
    })
}
