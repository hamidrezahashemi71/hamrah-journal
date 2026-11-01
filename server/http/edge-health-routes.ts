import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { edgeHealthViewOf, weekDaysOf, type EdgeHealthView } from '../../shared/edge-health/view.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { latestProposalSymbol } from '../repository/context-proposals.ts'
import { latestEdgeHealth } from '../repository/edge-health.ts'
import { listReconciliationsOfDays } from '../repository/signal-reconciliations.ts'

/**
 * **«سلامت لبه» — the newest week's run and its week's execution gap, read** (SIG-C, D-889). GET only: nothing here
 * writes, and nothing a request sends can make a run — the weekly pass computes them on MetaTrader's bars, and only it
 * writes. A journal read, mounted whether the loop runs or not.
 */
export const EDGE_HEALTH_PATH = '/api/edge-health'

const Params = z.strictObject({ id: IdSchema })

export function edgeHealthRoutes({ db }: { db: Db }) {
  return new Hono()
    .get('/accounts/:id', zValidator('param', Params), (c) => {
      const { id } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const symbol = latestProposalSymbol(db, id)
      const health = symbol === null ? null : latestEdgeHealth(db, id, symbol)
      const week = health === null ? null : { ...weekDaysOf(health.period_to), symbol: health.symbol }
      const view: EdgeHealthView = edgeHealthViewOf(account.currency, health, week === null ? [] : listReconciliationsOfDays(db, id, week.symbol, week.from, week.to))
      return c.json(view)
    })
}

export type EdgeHealthAppType = ReturnType<typeof edgeHealthRoutes>
