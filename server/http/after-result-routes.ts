import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { pendingOf } from '../../shared/after-result/answers.ts'
import { isAskedKind } from '../../shared/after-result/asks.ts'
import type { PendingResults } from '../../shared/schemas/after-result.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { EntryTriggerInputSchema } from '../../shared/schemas/entry-trigger.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { PlanAdherenceSchema } from '../../shared/schemas/trade-review.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { afterResultRefusal } from '../domain/after-result/refusal.ts'
import { getAccount } from '../repository/accounts.ts'
import { answerAdherence } from '../repository/card-adherence.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { listCardsOfPositions } from '../repository/card-batch.ts'
import { getCard } from '../repository/cards.ts'
import { recordEntryTrigger } from '../repository/entry-triggers.ts'
import { headerCallDay } from './account-broker-day.ts'
import { afterResultsOfDay } from './after-result-read.ts'

/**
 * **The questions after a result** (HOUG-1 items 1 + 6 as amended; the owner's plan-mode rulings of 2026-11-19, D-1024),
 * mounted at `/api` by `app.ts` — a journal read and two journal writes; nothing here reaches MetaTrader.
 *
 * - `GET /after-result/accounts/:id/pending` — today's closing results still missing an answer, oldest first, on the
 *   header's own day (`headerCallDay`); none with no broker clock, and none for an account of the simulator (his D4).
 *   A GET: the dialog's host reads it on every page.
 * - `POST /cards/:id/adherence` — «طبق پلن؟» into the blank only, with its revision (`answerAdherence`): 200 with the
 *   answer; **409 `already answered`** when the trade held one — his first stands, nothing written.
 * - `POST /cards/:id/entry-trigger` — what brought him in, written once (`recordEntryTrigger`): 201 with the row; 409 as
 *   above.
 * - Both: 404 for a card not in the journal (none, or in the bin); 400 with the reason for a card never asked
 *   (`afterResultRefusal`: another kind, a trade he typed, a later leg whose leg 1 is held), the mechanical player's
 *   (`MechanicalNotEditable`, a `WriteRefused`), or a body that is not one answer. The instant is the server's clock,
 *   with his offset (rules 3 and 8). An account of the simulator is not refused: the dialog never asks there (D4), and
 *   its trade form writes «طبق پلن؟» as any other.
 */
export const AdherenceInputSchema = z.strictObject({ plan_adherence: PlanAdherenceSchema })

/** Whether the journal holds this later leg's leg 1 live — the card whose ticket names its pyramid. */
const leg1Held = (db: Db, card: Card): boolean =>
  card.pyramid_id !== null && listCardsOfPositions(db, card.account_id, [card.pyramid_id]).some((one) => one.id !== card.id && isAskedKind(one.kind) && one.mt5_ticket === card.pyramid_id)

export function afterResultRoutes({ db, now }: { db: Db; now: () => Date }) {
  const Param = z.strictObject({ id: IdSchema })
  return new Hono()
    .get('/after-result/accounts/:id/pending', zValidator('param', Param), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const day = headerCallDay(db, account, now())
      const answer: PendingResults = {
        day,
        results: day === null || account.account_type === 'SIM' ? [] : pendingOf(afterResultsOfDay(db, account.id, day), day),
      }
      return c.json(answer)
    })
    .post('/cards/:id/adherence', zValidator('param', Param), zValidator('json', AdherenceInputSchema), (c) => {
      const card = getCard(db, c.req.valid('param').id)
      if (card === null) return c.json({ error: 'not found' } as const, 404)
      const refusal = afterResultRefusal(card, leg1Held(db, card))
      if (refusal !== null) return c.json({ error: refusal }, 400)
      const { plan_adherence } = c.req.valid('json')
      const written = answerAdherence(db, { cardId: card.id, adherence: plan_adherence, at: nowIsoWithOffset(now()), written: BY_OWNER })
      return written === 'ALREADY' ? c.json({ error: 'already answered' } as const, 409) : c.json({ card_id: card.id, plan_adherence }, 200)
    })
    .post('/cards/:id/entry-trigger', zValidator('param', Param), zValidator('json', EntryTriggerInputSchema), (c) => {
      const card = getCard(db, c.req.valid('param').id)
      if (card === null) return c.json({ error: 'not found' } as const, 404)
      const refusal = afterResultRefusal(card, leg1Held(db, card))
      if (refusal !== null) return c.json({ error: refusal }, 400)
      const row = { card_id: card.id, account_id: card.account_id, entry_trigger: c.req.valid('json').entry_trigger, answered_at: nowIsoWithOffset(now()) }
      return recordEntryTrigger(db, row) === 'ALREADY' ? c.json({ error: 'already answered' } as const, 409) : c.json(row, 201)
    })
}

/** The routes' type, for the client's typed calls (`client/features/after-result/api.ts`). */
export type AfterResultAppType = ReturnType<typeof afterResultRoutes>
