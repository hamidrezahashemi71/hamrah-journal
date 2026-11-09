import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { ContextAnswersSchema } from '../../shared/schemas/trade-context.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { contextRefusal } from '../domain/trade-context/refusal.ts'
import { getCard } from '../repository/cards.ts'
import { recordContextAnswers } from '../repository/trade-context.ts'

/**
 * **A #trade's five context answers, written once** (SMB7-B, the owner's SMB7 ruling 5b, D-935), mounted at `/api` by
 * `app.ts` beside ★ and the tags — like them, **not a card edit**: no revision, no `updated_at`, and so never a #live.
 *
 * - `POST /cards/:id/context` — the five values (`ContextAnswersSchema`: YES · NO · UNKNOWN, SKIPPED as a suffix).
 *   201 with the row; **409 `already answered`** when the trade has its set — the first stands, nothing is written;
 *   404 for a card not in the journal (none, or in the bin); 400 with the reason for a card that is never asked
 *   (`contextRefusal`), the mechanical player's (`MechanicalNotEditable`, a `WriteRefused`), or a body that is not
 *   five values.
 * - `answered_at` is the server's clock at the write, with his offset (rules 3 and 8).
 */
export function tradeContextRoutes({ db, now }: { db: Db; now: () => Date }) {
  return new Hono()
    .post('/cards/:id/context', zValidator('json', ContextAnswersSchema), (c) => {
      const card = getCard(db, c.req.param('id'))
      if (card === null) return c.json({ error: 'not found' } as const, 404)
      const refusal = contextRefusal(card)
      if (refusal !== null) return c.json({ error: refusal }, 400)
      const row = { card_id: card.id, account_id: card.account_id, ...c.req.valid('json'), answered_at: nowIsoWithOffset(now()) }
      return recordContextAnswers(db, row) === 'ALREADY' ? c.json({ error: 'already answered' } as const, 409) : c.json(row, 201)
    })
}

/** The routes' type, for the client's typed calls (`client/features/trade-context/api.ts`). */
export type TradeContextAppType = ReturnType<typeof tradeContextRoutes>
