import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { placeOf } from '../../shared/feed-move/order.ts'
import type { MoveRefusal } from '../../shared/feed-move/rules.ts'
import { FeedMoveInputSchema } from '../../shared/schemas/feed-move.ts'
import type { Db } from '../db/connection.ts'
import { decideMove, decidePutBack, type DayFacts } from '../domain/feed-move.ts'
import { feedCardsOfDay, kindsUnder, setMovedTo } from '../repository/card-feed-place.ts'
import * as cards from '../repository/cards.ts'

/** The log's English; the page turns the code into his words (C3). */
const SAID: Readonly<Record<MoveRefusal, string>> = {
  NOT_HIS: 'this kind of card stands at its own time',
  NESTED: 'a card drawn under another is taken out first',
  HOLDS_RECORD: 'a trade, a result or a balance card hangs under this one',
  DAY_CHANGED: 'the day changed since the page read it',
  NO_ROOM: 'no place is left between these two',
}

/**
 * **His move of a card to another place in its day's list** (FEED-MOVE-1, D-1181) — `PUT /api/cards/:id/moved-to`. The day is
 * read, the move decided (`domain/feed-move.ts`) and the two columns of the one card written inside ONE transaction, so what a
 * sync or the guard writes is wholly before it or wholly after it. Structure, not an edit: no time, no stamp, no history.
 *
 * 200 `{ card, was }` — `was` is what the fifteen seconds' undo sends back · 404 unknown, or in the bin · 409 with its code, and
 * nothing written.
 */
export function feedMoveRoutes({ db }: { db: Db }) {
  return new Hono().put('/cards/:id/moved-to', zValidator('json', FeedMoveInputSchema), (c) => {
    const input = c.req.valid('json')
    const done = db.transaction(() => {
      const card = cards.getCard(db, c.req.param('id'))
      if (card === null) return null
      const facts: DayFacts = {
        live: cards.listCardsByDay(db, card.account_id, card.day),
        everyState: feedCardsOfDay(db, card.account_id, card.day),
        kindsUnder: kindsUnder(db, card.id),
      }
      const decision = input.to === 'gap'
        ? decideMove(card, { olderId: input.older_id, newerId: input.newer_id }, facts)
        : decidePutBack(card, { place: input.place, insteadOf: input.instead_of, day: input.day, occurredAt: input.occurred_at }, facts)
      if (decision.refusal !== null) return { refusal: decision.refusal }
      setMovedTo(db, card.id, decision.place)
      return { refusal: null, card: cards.getCard(db, card.id), was: placeOf(card) }
    })()
    if (done === null) return c.json({ error: 'not found' }, 404)
    return done.refusal === null ? c.json({ card: done.card, was: done.was }) : c.json({ error: SAID[done.refusal], refusal: done.refusal }, 409)
  })
}
