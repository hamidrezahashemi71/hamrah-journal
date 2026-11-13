import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { PlayTagInputSchema, type UntaggedToday } from '../../shared/schemas/play-tag.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { tagPlays, untaggedTradesOf } from '../repository/card-play.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { headerCallDay } from './account-broker-day.ts'

/**
 * **A trade's play, settled after the fact** (PLAY-1A item 1.3; the owner's ruling Q3, D-993) — a journal read and a
 * journal write; nothing here reaches MetaTrader.
 *
 * - `GET …/untagged-today`: today's trades with no play — on the header's own day (`headerCallDay`), and **only once
 *   «پایان روز» was pressed on it**: in-session nothing here asks (R17 speaks there; a trade is never blocked).
 * - `POST …/tag`: his press — the cards and the play; written into blanks only, each with its revision (`tagPlays`). A
 *   play the list does not hold is a 400 in words (`PlayRefused`, the app's `WriteRefused` answer). The instant is the
 *   server's own clock.
 */
export function playRoutes({ db, now }: { db: Db; now: () => Date }) {
  const Param = z.strictObject({ id: IdSchema })
  return new Hono()
    .get('/plays/accounts/:id/untagged-today', zValidator('param', Param), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const day = headerCallDay(db, account, now())
      const ended = day !== null && getDayEnd(db, account.id, day) !== null
      const offsets = account.mt5_account_number === null ? [] : listOffsetsFor(db, account.id, account.mt5_account_number)
      const answer: UntaggedToday = { day, ended, trades: day !== null && ended ? untaggedTradesOf(db, account.id, day, offsets) : [] }
      return c.json(answer)
    })
    .post('/plays/accounts/:id/tag', zValidator('param', Param), zValidator('json', PlayTagInputSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { card_ids, setup_id, with_plan } = c.req.valid('json')
      return c.json(tagPlays(db, { accountId: account.id, cardIds: card_ids, setupId: setup_id, withPlan: with_plan, at: nowIsoWithOffset(now()), written: BY_OWNER }))
    })
}

export type PlayAppType = ReturnType<typeof playRoutes>
