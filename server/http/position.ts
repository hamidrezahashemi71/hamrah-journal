import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { positionAnswer, type PositionAnswer } from '../../shared/live-position.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { PositionTicketSchema } from '../../shared/schemas/trade-review.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { LiveSource } from '../terminal/live-source.ts'

/**
 * **One open position of one journal account, for its #trade card's live lines** (FIELD-1B, D-579) — read when the
 * card asks, judged by `shared/live-position.ts`, and **written nowhere**. This route has no statement that writes.
 *
 * `GET /:number?account=<id>` — the number of a `POSITION:` ticket. Always a 200 with `open`, `closed` or `absent`
 * and its reason; a 400 for a ticket or account id that is not one, and a 404 for an account the journal does not
 * hold. An account linked to no login is answered without asking the terminal, as the quote route answers it.
 */
const PositionQuerySchema = z.strictObject({ account: IdSchema })

export function positionRoutes(source: LiveSource, db: Db) {
  return new Hono().get('/:number', zValidator('query', PositionQuerySchema), async (c) => {
    const ticket = PositionTicketSchema.safeParse(`POSITION:${c.req.param('number')}`)
    if (!ticket.success) return c.json({ error: 'a position is its MetaTrader number' } as const, 400)
    const account = getAccount(db, c.req.valid('query').account)
    if (account === null) return c.json({ error: 'not found' } as const, 404)

    const absent = (reason: Extract<PositionAnswer, { state: 'absent' }>['reason']) => c.json<PositionAnswer>({ state: 'absent', reason })
    const login = account.mt5_account_number
    if (login === null) return absent('other-account')

    const reading = await source.readLive(c.req.raw.signal)
    if (reading.state === 'absent') return absent(reading.reason)
    if (reading.state === 'unreadable') return absent('unreadable')
    return c.json<PositionAnswer>(positionAnswer(reading.snapshot, login, ticket.data, (symbol) => getInstrument(db, account.id, symbol)?.price_scale ?? null))
  })
}
