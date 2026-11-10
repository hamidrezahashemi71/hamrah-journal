import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getPrepRun } from '../repository/prep.ts'
import { confirmPrep } from '../routine/write.ts'

/**
 * **«تأیید پرپ» — his press on the prep card** (PREP-1 item 5; SMB7-C, S2). One journal write, once: the day's routine
 * row's `prep_confirmed_at` (0062), on the run's own broker day, stamped by the server's own clock — the same column the
 * flow's structure step writes, so the card and the flow can never make two facts of one press. A second press changes
 * nothing and says so (`confirmed: false`); the answer is the routine row either way, so the card shows what is stored.
 *
 * Only a run with its card can be pressed — the press is on the card — and only from the live account it belongs to.
 * Never a gate (SMB7): nothing reads it to allow or refuse anything.
 */
export const PREP_PATH = '/api/prep'

export function prepRoutes({ db, now }: { db: Db; now: () => Date }) {
  return new Hono().post(
    '/runs/:id/confirm',
    zValidator('param', z.strictObject({ id: IdSchema })),
    zValidator('json', z.strictObject({ account_id: IdSchema })),
    (c) => {
      const run = getPrepRun(db, c.req.valid('param').id)
      // Not an archived account's: it takes no import, and no press either (`data-integrity-reviewer`, PREP-1).
      if (run === null || run.account_id !== c.req.valid('json').account_id || run.card_id === null || getAccount(db, run.account_id)?.archived_at !== null) return c.json({ error: 'not found' } as const, 404)
      const answer = confirmPrep(db, run.account_id, run.broker_day, now())
      return c.json({ confirmed: answer.outcome === 'WRITTEN', routine: answer.row })
    },
  )
}

export type PrepAppType = ReturnType<typeof prepRoutes>
