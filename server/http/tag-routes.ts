import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { DayTackInputSchema } from '../../shared/schemas/day-tack.ts'
import { CardStarInputSchema, CardTagsInputSchema, TagCreateSchema, TagPatchSchema } from '../../shared/schemas/tag.ts'
import { MarksSchema } from '../../shared/text-marks/marks.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { setMarks } from '../repository/card-marks.ts'
import { setStarred } from '../repository/card-star.ts'
import { createTag, listTags, setCardTags, updateTag } from '../repository/tags.ts'
import { tackCard, untackCard } from './day-tack.ts'

/**
 * **His tags and ★** (FIELD-1D, owner's brief of 2026-10-18; D-593, D-594), mounted at `/api` by `app.ts` — in a file
 * of their own for D-215's reason, `app.ts` being at its ceiling.
 *
 * Settings → «برچسب‌ها» reads and writes an account's list; a card's «…» menu sends the set of tags it now carries, and
 * its ★ one flag. **Neither is a card edit**: no card's `updated_at` moves (D-594). A name already taken, a tag of
 * another account, an archived tag put on a card: a 400 with a sentence (`TagRefused`, a `WriteRefused`, in `app.ts`).
 * There is no delete — a tag is archived, and restored (the brief).
 */
const notFound = { error: 'not found' } as const

export function tagRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  const stamp = (): string => nowIsoWithOffset(now())

  return new Hono()
    .get('/accounts/:id/tags', (c) => {
      const account = getAccount(db, c.req.param('id'))
      return account === null ? c.json(notFound, 404) : c.json(listTags(db, account.id))
    })
    .post('/accounts/:id/tags', zValidator('json', TagCreateSchema), (c) => {
      const account = getAccount(db, c.req.param('id'))
      if (account === null) return c.json(notFound, 404)
      return c.json(createTag(db, account.id, newId(), c.req.valid('json'), stamp()), 201)
    })
    .patch('/tags/:id', zValidator('json', TagPatchSchema), (c) => {
      const tag = updateTag(db, c.req.param('id'), c.req.valid('json'), stamp())
      return tag === null ? c.json(notFound, 404) : c.json(tag)
    })
    /** The card's whole set; a card in the bin, or none, is a 404. Answers the ids it now carries, in his order. */
    .put('/cards/:id/tags', zValidator('json', CardTagsInputSchema), (c) => {
      const tagIds = setCardTags(db, c.req.param('id'), c.req.valid('json').tag_ids, stamp())
      return tagIds === null ? c.json(notFound, 404) : c.json({ tag_ids: tagIds })
    })
    .put('/cards/:id/starred', zValidator('json', CardStarInputSchema), (c) => {
      const card = setStarred(db, c.req.param('id'), c.req.valid('json').starred)
      return card === null ? c.json(notFound, 404) : c.json({ starred: card.starred })
    })
    /**
     * «سنجاق» (DAY-PIN-1, 0087, D-1117) — up to two cards at the top of their day, and not a card edit, as ★ is not. A third is
     * refused, 409, with the two that hold the day's places; nothing is written then, nor for a card already tacked.
     */
    .put('/cards/:id/day-tack', zValidator('json', DayTackInputSchema), (c) => {
      const id = c.req.param('id')
      if (!c.req.valid('json').tacked) return untackCard(db, id) ? c.json({ day_tack: null }) : c.json(notFound, 404)
      const answer = tackCard(db, id)
      if (answer === null) return c.json(notFound, 404)
      return 'held' in answer ? c.json({ error: 'two cards of this day are tacked already', held: answer.held }, 409) : c.json(answer)
    })
    /**
     * His size, colour and bold on the text, from the read screen (READ-1) — not a card edit either, as ★ is not. `body` is
     * the text the offsets were counted in; a card's text changed since is refused (`setMarks`).
     */
    .put('/cards/:id/marks', zValidator('json', z.strictObject({ marks: MarksSchema.nullable(), body: z.string() })), (c) => {
      const { marks, body } = c.req.valid('json')
      const card = setMarks(db, c.req.param('id'), marks, body)
      return card === null ? c.json(notFound, 404) : c.json({ body_marks: card.body_marks })
    })
}
