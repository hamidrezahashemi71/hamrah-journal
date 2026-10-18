import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { offersReminder } from '../../shared/card-kinds/reminder.ts'
import { CreateCardInputSchema, NO_RECORDED_STOPS, UpdateCardInputSchema } from '../../shared/schemas/card-input.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import * as cards from '../repository/cards.ts'
import { BY_OWNER, latestRevisionId } from '../repository/card-revisions.ts'
import { applyCardReminder } from '../repository/reminders.ts'
import { balanceAtPlan } from './balance-at-plan.ts'
import { setRevisionHeader } from './revision-header.ts'

/**
 * **Writing a card: create and patch** — moved out of `app.ts` whole when a #note's reminder, saved with its card in
 * one transaction (FIELD-1C, plan dialog Q4, D-590), would have grown that file past its ceiling (D-141). Mounted at
 * `/api` from `createApp`, so its errors are `toErrorResponse`'s, as before, and the typed client's paths are unchanged.
 */
const notFound = { error: 'not found' } as const

export function cardWriteRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    /**
     * The position columns ride in on the spread rather than being named one by one, which is
     * what keeps a column added in a future migration out of this route entirely: they are
     * already parsed, already defaulted to null by `CardRowSchema`, and this layer holds no rules
     * about them. Only the four the server owns or defaults are written out below.
     */
    .post('/cards', zValidator('json', CreateCardInputSchema), (c) => {
      const { reminder, ...input } = c.req.valid('json')
      const at = stamp()
      const day = input.day ?? localDay(now())
      // A #note's «یادآور» rides in the same request (FIELD-1C, Q4): written with the card in one transaction, or neither.
      if (reminder !== undefined && !offersReminder(input.kind)) return c.json({ error: 'this kind has no reminder' } as const, 400)

      const card = db.transaction(() => {
        const created = cards.createCard(db, {
          ...input,
          day,
          occurred_at: input.occurred_at ?? at,
          timeframe: input.timeframe ?? null,
          body: input.body ?? '',
          profit_minor: input.profit_minor ?? null,
          loss_minor: input.loss_minor ?? null,
          balance_at_plan_minor: balanceAtPlan(db, input.kind, input.account_id),
          deleted_at: null, settles_card_id: null, starred: 0, ...NO_RECORDED_STOPS, // only the day sync links a result (D-334) or sets these (D-375)
          sort_index: nextSortIndex(cards.getMaxSortIndex(db, input.account_id, day)),
          id: newId(),
          created_at: at,
          updated_at: at,
        }, BY_OWNER)
        applyCardReminder(db, created, reminder, now(), newId)
        return created
      })()
      // Its revision 0, for the save's images to join (FIELD-1E, D-604).
      setRevisionHeader(c, latestRevisionId(db, card.id))
      return c.json(card, 201)
    })

    /**
     * Patch a card. Moving one to another day re-positions it at the END of that day
     * (SPEC.md §5) — otherwise it would keep the index it held in its old day and collide with
     * whatever already sits there.
     */
    .patch('/cards/:id', zValidator('json', UpdateCardInputSchema), (c) => {
      const id = c.req.param('id')
      const { reminder, ...patch } = c.req.valid('json')

      const current = cards.getCard(db, id)
      if (current === null) return c.json(notFound, 404)
      if (reminder !== undefined && !offersReminder(current.kind)) return c.json({ error: 'this kind has no reminder' } as const, 400)

      const movedTo = patch.day !== undefined && patch.day !== current.day ? patch.day : null
      const withPosition: cards.CardUpdate =
        movedTo === null
          ? patch
          : {
              ...patch,
              sort_index: nextSortIndex(cards.getMaxSortIndex(db, current.account_id, movedTo)),
            }

      const held = latestRevisionId(db, id)
      const updated = db.transaction(() => {
        const written = cards.updateCard(db, id, withPosition, stamp(), BY_OWNER)
        if (written !== null) applyCardReminder(db, written, reminder, now(), newId)
        return written
      })()
      if (updated === null) return c.json(notFound, 404)
      // The revision this save wrote, for its images to join; none when it changed no column (D-604).
      const revision = latestRevisionId(db, id)
      setRevisionHeader(c, revision === held ? null : revision)
      return c.json(updated)
    })
}
