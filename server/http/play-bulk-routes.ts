import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { Account } from '../../shared/schemas/account.ts'
import { PlayBulkInputSchema, PlayBulkPreviewInputSchema, PlayBulkUndoInputSchema } from '../../shared/schemas/play-bulk.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { changePlays, previewPlays } from '../repository/play-bulk.ts'
import { undoPlays } from '../repository/play-bulk-undo.ts'
import { ownOrdersKeyOf } from './own-orders-door.ts'

/**
 * **«تغییر گروهی پلی»** (SETUP-BULK-1, D-1189) — journal reads and journal writes; nothing here reaches MetaTrader, and the one
 * thing asked of the executor is whether a plan's order may be there, through its door (C13).
 *
 * - `POST …/bulk/preview`: what the change would do, card by card, and the account's last one — a read, a POST for its body.
 * - `POST …/bulk`: the change he confirmed, in one transaction, or a 409 with its code and nothing written (`BulkRefused`).
 * - `POST …/bulk/undo`: the account's last change taken back whole, or a 409 naming the cards that keep it from being.
 *
 * A play the list does not hold is a 400 in words (`PlayRefused`). The instant is the server's own clock, the batch's id its own.
 */
export function playBulkRoutes({ db, now, newId, simulated }: { db: Db; now: () => Date; newId: () => string; /** The simulator's own journal. */ simulated: boolean }) {
  const Param = z.strictObject({ id: IdSchema })
  const notFound = { error: 'not found' } as const
  const isSim = (account: Pick<Account, 'account_type'>): boolean => simulated || account.account_type === 'SIM'
  const ownOrdersKey = (planId: string): string | null => ownOrdersKeyOf(db, planId)
  return new Hono()
    .post('/plays/accounts/:id/bulk/preview', zValidator('param', Param), zValidator('json', PlayBulkPreviewInputSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      const { refs, setup_id } = c.req.valid('json')
      return c.json(previewPlays(db, { account, refs, setupId: setup_id, sim: isSim(account), ownOrdersKey }))
    })
    .post('/plays/accounts/:id/bulk', zValidator('param', Param), zValidator('json', PlayBulkInputSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      const { refs, setup_id, expect } = c.req.valid('json')
      return c.json(changePlays(db, { account, refs, setupId: setup_id, expect, sim: isSim(account), ownOrdersKey, at: nowIsoWithOffset(now()), batchId: newId() }))
    })
    .post('/plays/accounts/:id/bulk/undo', zValidator('param', Param), zValidator('json', PlayBulkUndoInputSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json(notFound, 404)
      return c.json(undoPlays(db, { accountId: account.id, batchId: c.req.valid('json').batch_id, at: nowIsoWithOffset(now()), sim: isSim(account) }))
    })
}

export type PlayBulkAppType = ReturnType<typeof playBulkRoutes>
