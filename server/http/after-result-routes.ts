import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { pendingOf } from '../../shared/after-result/answers.ts'
import type { PendingResults } from '../../shared/schemas/after-result.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { EntryTriggerInputSchema, TogetherSchema } from '../../shared/schemas/entry-trigger.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { PlanAdherenceSchema } from '../../shared/schemas/trade-review.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { groupRefusal } from '../domain/after-result/refusal.ts'
import { getAccount } from '../repository/accounts.ts'
import { answerAdherence } from '../repository/card-adherence.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { getCard } from '../repository/cards.ts'
import { entryTriggerRowOf, recordEntryTriggers } from '../repository/entry-triggers.ts'
import { headerCallDay } from './account-broker-day.ts'
import { afterResultsOfDay } from './after-result-read.ts'

/**
 * **The questions after a result** (HOUG-1 items 1 + 6 as amended; the owner's plan-mode rulings of 2026-11-19, D-1024),
 * mounted at `/api` by `app.ts` — a journal read and two journal writes; nothing here reaches MetaTrader.
 *
 * - `GET /after-result/accounts/:id/pending` — today's closing results still missing an answer, oldest first, on the
 *   header's own day (`headerCallDay`); none with no broker clock, and none for an account of the simulator (his D4).
 *   A GET: the dialog's host reads it on every page.
 * - `POST /cards/:id/adherence` — «طبق پلن؟» into the blanks only, each with its revision (`answerAdherence`): 200 with
 *   the answer; **409 `already answered`** when every trade held one — his first stands, nothing written.
 * - `POST /cards/:id/entry-trigger` — what brought him in, written once per trade (`recordEntryTriggers`): 201 with the
 *   path card's row; 409 as above.
 * - **Both take `together`** (UX-12 item 8, D-1094; the two bodies extended — the method, the path and the validator
 *   count unchanged): the other trades the answer is for — every leg of the trades that closed together — judged whole
 *   first (`groupRefusal`) and written in one transaction: all or none.
 * - Both: 404 for the path's card not in the journal (none, or in the bin); 400 with the reason for any trade never asked
 *   (`afterResultRefusal`: another kind, a trade he typed), one of `together` not in the journal or of another account,
 *   the mechanical player's (`MechanicalNotEditable`, a `WriteRefused`), or a body that is not one answer — and then
 *   nothing is written. The instant is the server's clock, with his offset (rules 3 and 8). An account of the simulator
 *   is not refused: the dialog never asks there (D4), and its trade form writes «طبق پلن؟» as any other.
 */
export const AdherenceInputSchema = z.strictObject({ plan_adherence: PlanAdherenceSchema, together: TogetherSchema })

/**
 * **The trades one answer is for, read and judged whole** (UX-12 item 8, D-1094): the path's card, then `together` —
 * every leg of the trades that closed together, or none with «جدا پاسخ می‌دهم». Read synchronously with the write that
 * follows (one connection, no await between), so nothing changes between the judging and the transaction.
 */
function groupOf(db: Db, id: string, together: readonly string[]): { ids: string[]; refused: string | null; first: Card | null } {
  const ids = [...new Set([id, ...together])]
  const cards = ids.map((one) => getCard(db, one))
  return { ids, refused: groupRefusal(cards), first: cards[0] ?? null }
}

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
      const { plan_adherence, together } = c.req.valid('json')
      const group = groupOf(db, c.req.valid('param').id, together)
      if (group.first === null) return c.json({ error: 'not found' } as const, 404)
      if (group.refused !== null) return c.json({ error: group.refused }, 400)
      const written = answerAdherence(db, { cardIds: group.ids, adherence: plan_adherence, at: nowIsoWithOffset(now()), written: BY_OWNER })
      if (written === 'ALREADY') return c.json({ error: 'already answered' } as const, 409)
      // What the path's card holds now — its own earlier answer stands when only another leg's blank was filled.
      return c.json({ card_id: group.first.id, plan_adherence: getCard(db, group.first.id)?.plan_adherence ?? plan_adherence }, 200)
    })
    .post('/cards/:id/entry-trigger', zValidator('param', Param), zValidator('json', EntryTriggerInputSchema), (c) => {
      const { entry_trigger, together } = c.req.valid('json')
      const group = groupOf(db, c.req.valid('param').id, together)
      const { first } = group
      if (first === null) return c.json({ error: 'not found' } as const, 404)
      if (group.refused !== null) return c.json({ error: group.refused }, 400)
      const answered_at = nowIsoWithOffset(now())
      const rows = group.ids.map((card_id) => ({ card_id, account_id: first.account_id, entry_trigger, answered_at }))
      if (recordEntryTriggers(db, rows) === 'ALREADY') return c.json({ error: 'already answered' } as const, 409)
      return c.json(entryTriggerRowOf(db, first.id) ?? rows[0], 201) // the path's card's row as held, as above
    })
}

/** The routes' type, for the client's typed calls (`client/features/after-result/api.ts`). */
export type AfterResultAppType = ReturnType<typeof afterResultRoutes>
