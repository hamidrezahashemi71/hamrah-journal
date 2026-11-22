import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { DAY_SECONDS } from '../../shared/broker-day.ts'
import type { BarsRangeAnswer } from '../../shared/schemas/bars-range.ts'
import { IdSchema, SymbolSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { BarsSource } from '../terminal/bars-source.ts'

/**
 * **The highest high and the lowest low of one symbol's M1 bars between two broker minutes** (SIG-HIST-1 item 5, D-1077)
 * — the core MetaTrader read path (O3), through the same `GET /bars` the excursions read (`BarsSource`), **written
 * nowhere**. The `signals` module asks it for item 29's line («قیمت به E1 · SL رسیده بود»); it knows no signal.
 *
 * `GET /:symbol?account=<id>&from=<broker seconds>&to=<broker seconds>`: both whole minutes, `from ≤ to`, at most one day
 * apart (one press of a form, never a history read). Always a 200 with an answer — no connector, a closed market and a
 * symbol at another scale are all ordinary; a 400 only for a request that is not one, a 404 for an account the journal
 * does not hold. The account must define the symbol at the scale MetaTrader prices it (INSTR-1), as the quote's route
 * asks; the bars are those of the MetaTrader that is open.
 */
const Minute = z.string().regex(/^\d{1,12}$/).transform(Number).refine((seconds) => seconds > 0 && seconds % 60 === 0, 'a whole minute, broker seconds')
const RangeQuery = z.strictObject({ account: IdSchema, from: Minute, to: Minute })
  .refine((query) => query.from <= query.to && query.to - query.from <= DAY_SECONDS, 'from ≤ to, at most a day apart')

export function barsRangeRoutes(bars: BarsSource, db: Db) {
  return new Hono().get('/:symbol', zValidator('query', RangeQuery), async (c) => {
    const symbol = SymbolSchema.safeParse(c.req.param('symbol'))
    if (!symbol.success) return c.json({ error: 'a symbol the journal can hold is 3 to 12 capital letters and digits' } as const, 400)
    const { account: accountId, from, to } = c.req.valid('query')
    const account = getAccount(db, accountId)
    if (account === null) return c.json({ error: 'not found' } as const, 404)
    const definition = getInstrument(db, account.id, symbol.data)
    if (definition === null) return c.json<BarsRangeAnswer>({ state: 'absent', reason: 'undefined-symbol' })
    const reading = await bars.readBars(symbol.data, from, to, c.req.raw.signal)
    if (reading.state === 'absent') return c.json<BarsRangeAnswer>({ state: 'absent', reason: reading.reason })
    if (reading.state === 'unreadable') return c.json<BarsRangeAnswer>({ state: 'unreadable' })
    const { snapshot } = reading
    if (snapshot.price_scale !== definition.price_scale) return c.json<BarsRangeAnswer>({ state: 'absent', reason: 'other-scale' })
    const inside = snapshot.bars.filter((bar) => bar.time >= from && bar.time <= to)
    if (inside.length === 0) return c.json<BarsRangeAnswer>({ state: 'absent', reason: 'no-bars' })
    return c.json<BarsRangeAnswer>({
      state: 'present', price_scale: snapshot.price_scale, bars: inside.length,
      high_scaled: Math.max(...inside.map((bar) => bar.high_scaled)), low_scaled: Math.min(...inside.map((bar) => bar.low_scaled)),
    })
  })
}
