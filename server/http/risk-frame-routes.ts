import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { IdSchema, SymbolSchema } from '../../shared/schemas/primitives.ts'
import { RiskFrameSchema } from '../../shared/schemas/risk-frame.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { setRiskFrame } from '../repository/instrument-frames.ts'

/**
 * **His risk frame for one of an account's symbols** (RISK-FRAME-1, D-1207) — the one write of Settings → «حساب» →
 * «ریسک هر نماد». A journal write; nothing here reaches MetaTrader.
 *
 * - The body is both numbers, every time, each `null` or a whole number of basis points (strict): a bad body, or a trade's
 *   risk above the symbol's day cap, is a 400 by the body's own schema — refused before anything is written.
 * - No such account, or no such instrument of it, is a 404; the row as it now stands is the answer.
 *
 * Its own file because `app.ts` is at its length ceiling; mounted beside the account's instruments read, behind the request
 * rule that stands in front of every route (C16).
 */
export function riskFrameRoutes({ db }: { db: Db }) {
  const Param = z.strictObject({ id: IdSchema, symbol: SymbolSchema })
  return new Hono().put('/accounts/:id/instruments/:symbol/risk-frame', zValidator('param', Param), zValidator('json', RiskFrameSchema), (c) => {
    const { id, symbol } = c.req.valid('param')
    if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
    const row = setRiskFrame(db, id, symbol, c.req.valid('json'))
    return row === null ? c.json({ error: 'not found' } as const, 404) : c.json(row)
  })
}
