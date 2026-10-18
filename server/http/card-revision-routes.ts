import { Hono } from 'hono'

import type { Db } from '../db/connection.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { getCard } from '../repository/cards.ts'

/**
 * **A card's edit history, read when its «تاریخچهٔ ویرایش» is opened** (FIELD-1E, D-606) — newest first, its creation
 * last. The day read carries only how many there are (`revision_counts`), so a day of long histories costs nothing
 * until one is opened. Read-only: there is no route that writes a revision, or puts a value back from one (D-601).
 * A card in the bin, or none, is a 404, as every card read is.
 */
const notFound = { error: 'not found' } as const

export function cardRevisionRoutes({ db }: { db: Db }) {
  return new Hono().get('/cards/:id/revisions', (c) => {
    const card = getCard(db, c.req.param('id'))
    return card === null ? c.json(notFound, 404) : c.json(listRevisions(db, card.id))
  })
}
