import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { Card } from '../../shared/schemas/card.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { TypedRiskInputSchema, type TypedRiskAnswer } from '../../shared/schemas/typed-risk.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { typeRisk, untypeRisk } from '../repository/card-risk-typed.ts'

/**
 * **A risk typed afterwards, on «تکمیل داده‌ها»** (PLAYS-1C, D-1002) — a journal write; nothing here reaches MetaTrader.
 *
 * - `POST …/typed-risk`: his press — the trade and the amount, in the account's minor units; written into the blank only
 *   (`typeRisk`). A refusal is a 400 in words (`TypedRiskRefused`, the app's `WriteRefused` answer).
 * - `DELETE …/typed-risk/:cardId`: his undo, from the strip — refused once the window has passed (`untypeRisk`).
 *
 * The instant is the server's own clock, injected — the window is judged by it.
 */
const answerOf = (card: Card): TypedRiskAnswer => ({ card_id: card.id, risk_typed_minor: card.risk_typed_minor, risk_typed_at: card.risk_typed_at })

export function typedRiskRoutes({ db, now }: { db: Db; now: () => Date }) {
  const Param = z.strictObject({ id: IdSchema })
  const CardParam = z.strictObject({ id: IdSchema, cardId: IdSchema })
  return new Hono()
    .post('/completion/accounts/:id/typed-risk', zValidator('param', Param), zValidator('json', TypedRiskInputSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { card_id, risk_minor } = c.req.valid('json')
      return c.json(answerOf(typeRisk(db, { accountId: account.id, cardId: card_id, riskMinor: risk_minor, at: nowIsoWithOffset(now()), written: BY_OWNER })))
    })
    .delete('/completion/accounts/:id/typed-risk/:cardId', zValidator('param', CardParam), (c) => {
      const { id, cardId } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const at = now()
      return c.json(answerOf(untypeRisk(db, { accountId: account.id, cardId, now: at, at: nowIsoWithOffset(at), written: BY_OWNER })))
    })
}

/** The client's typed view of these routes alone (`client/features/completion/api.ts`), as `PlayAppType` is. */
export type TypedRiskAppType = ReturnType<typeof typedRiskRoutes>
