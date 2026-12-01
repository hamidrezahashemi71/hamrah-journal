import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { backupsHoldingCard } from '../backup/catalog.ts'
import type { Db } from '../db/connection.ts'
import * as accounts from '../repository/accounts.ts'
import { countImagesByCard } from '../repository/card-images.ts'
import { getCard } from '../repository/cards.ts'
import { countRemindersOfCard } from '../repository/reminders.ts'
import {
  countLinkedCards,
  countLiveImages,
  countLiveMoments,
  countSettlingCards,
  deleteCard,
  deleteCardPermanently,
  getCardInAnyState,
  listDeletedCardsByDay,
} from '../repository/deleted-cards.ts'
import { countDayDeletion, deleteDayCards } from '../repository/day-deletion.ts'
import { cardCopyRoutes } from './card-copy.ts'
import { restoreFromBin } from './day-tack.ts'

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
  /** For the paste mounted below, which makes new rows. */
  newId: () => string
  mediaRoot: string
  backupsRoot: string
}

const notFound = { error: 'not found' } as const

/** The cards the confirmation counted: the only ones a "delete all" may mark. */
const DayDeletionSchema = z.strictObject({ ids: z.array(IdSchema) })

export function deletedCardRoutes({ db, now, newId, mediaRoot, backupsRoot }: DeletedCardRouteDeps) {
  return new Hono()
    /**
     * Pasting a copied card as a new one — `card-copy.ts` (UX-4). Mounted here and not in `app.ts`, which is at its
     * ceiling and could not take the line; this file is already where a card's routes beyond create and patch live.
     */
    .route('/', cardCopyRoutes({ db, now, newId, mediaRoot }))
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

    /** What "delete all" for the day would mark and cost — read when its confirmation opens (rule 6, UX-1 item 2). */
    .get('/accounts/:id/days/:day/delete-counts', (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      const day = LocalDaySchema.safeParse(c.req.param('day'))
      if (!day.success) return c.json({ error: 'not a day' }, 400)
      return c.json(countDayDeletion(db, account.id, day.data))
    })

    /**
     * "Delete all" for one account's day (UX-1 item 2, D-363): every live card of it marked, in one transaction —
     * answered with the cards marked, which the client's one fifteen-second window then holds. `ids` are the cards the
     * confirmation counted; a day that no longer holds exactly those is a 409 with its new counts, and nothing marked.
     */
    .delete('/accounts/:id/days/:day/cards', zValidator('json', DayDeletionSchema), (c) => {
      const account = accounts.getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      const day = LocalDaySchema.safeParse(c.req.param('day'))
      if (!day.success) return c.json({ error: 'not a day' }, 400)
      const result = deleteDayCards(db, account.id, day.data, c.req.valid('json').ids, nowIsoWithOffset(now()))
      return 'changed' in result ? c.json({ error: 'the day changed', counts: result.changed }, 409) : c.json(result.marked)
    })

    /**
     * Put a deleted card back as it was: `{ card, tack_dropped }` — the tack it could not take back, two other cards of its day
     * being tacked since (D-1117), is said and never silent. A card that is not deleted is a 404: there is nothing to restore.
     */
    .post('/cards/:id/restore', (c) => {
      const restored = restoreFromBin(db, c.req.param('id'))
      return restored === null ? c.json(notFound, 404) : c.json(restored)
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
        images: countImagesByCard(db, id) + countLiveImages(db, id), // its #live cards' too: the delete removes them (LIVE-1)
        linked: countLinkedCards(db, id),
        settled: countSettlingCards(db, id),
        moments: countLiveMoments(db, id), // its #live cards, which go with it (LIVE-1)
        reminders: countRemindersOfCard(db, id),
        backups: backupsHoldingCard(backupsRoot, id),
      })
    })

    /** Destroy a deleted card, its image rows and its files (D-224). A live or missing card is a 404. */
    .delete('/cards/:id/permanent', (c) => {
      const removed = deleteCardPermanently(db, mediaRoot, c.req.param('id'))
      return removed === null ? c.json(notFound, 404) : c.json(removed)
    })
}
