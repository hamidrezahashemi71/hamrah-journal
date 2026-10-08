import { Hono } from 'hono'

import { nowIsoWithOffset } from '../../shared/time.ts'
import { backupsHoldingCard } from '../backup/catalog.ts'
import type { Db } from '../db/connection.ts'
import * as accounts from '../repository/accounts.ts'
import { countImagesByCard } from '../repository/card-images.ts'
import { getCard } from '../repository/cards.ts'
import {
  countLinkedCards,
  countSettlingCards,
  deleteCard,
  deleteCardPermanently,
  getCardInAnyState,
  listDeletedCardsByDay,
  restoreCard,
} from '../repository/deleted-cards.ts'

/**
 * Deleting a card and taking it back (14e, D-218), mounted at `/api` by `app.ts` — and, since 14g, destroying one that
 * is already deleted (D-224).
 *
 * Its own file for D-215's reason: `app.ts` sits at its line ceiling, and the delete route moved here with the two
 * new ones so the three halves of one feature are read together. Writes here **do** take the day's automatic
 * backup — they change the journal like any other, and `app.ts`' middleware sees every path it mounts.
 */

export interface DeletedCardRouteDeps {
  db: Db
  now: () => Date
  mediaRoot: string
  backupsRoot: string
}

const notFound = { error: 'not found' } as const

export function deletedCardRoutes({ db, now, mediaRoot, backupsRoot }: DeletedCardRouteDeps) {
  return new Hono()
    /**
     * The true child counts for a card, so its delete confirmation can state them (SPEC.md §5),
     * exactly as `/api/accounts/:id/counts` does one level up. Moved here from `app.ts` on 23B-4, beside the delete
     * it is asked for, when the clock notice's mount would have taken `app.ts` past its ceiling.
     *
     * Every card answered `{ images: 0 }` until day 8 made images creatable. It is a real query
     * regardless: a hardcoded zero here would be a sentence that quietly goes wrong the day
     * images arrive, and nothing would fail to say so.
     */
    .get('/cards/:id/counts', (c) => {
      const id = c.req.param('id')
      if (getCard(db, id) === null) return c.json(notFound, 404)
      return c.json({ images: countImagesByCard(db, id) })
    })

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

    /**
     * What a permanent delete would take with it (14g §3): the images, the cards whose link to this one would be cut,
     * and how many kept backups still hold it. Only for a deleted card — a live one is a 404 here, as it is below, so
     * the confirmation cannot even be read for a card on the day.
     */
    .get('/cards/:id/permanent-counts', (c) => {
      const id = c.req.param('id')
      const card = getCardInAnyState(db, id)
      if (card === null || card.deleted_at === null) return c.json(notFound, 404)
      return c.json({
        images: countImagesByCard(db, id),
        linked: countLinkedCards(db, id),
        settled: countSettlingCards(db, id),
        backups: backupsHoldingCard(backupsRoot, id),
      })
    })

    /** Destroy a deleted card, its image rows and its files (D-224). A live or missing card is a 404. */
    .delete('/cards/:id/permanent', (c) => {
      const removed = deleteCardPermanently(db, mediaRoot, c.req.param('id'))
      return removed === null ? c.json(notFound, 404) : c.json(removed)
    })
}
