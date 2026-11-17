import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { clockBasis } from '../../shared/clock-history.ts'
import { quoteAnswer, type QuoteAnswer } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { IdSchema, SymbolSchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'

/**
 * **MetaTrader's Bid and Ask for one symbol of one journal account** (PLAN-1 item 5) — read when the calculator asks,
 * judged by `shared/quote.ts`, and **written nowhere**. This route has no statement that writes: a quote is an input
 * to a form, never a stored fact (ADDENDUM_live_quotes.md §3).
 *
 * `GET /:symbol?account=<id>`. Always a 200 with `present` or `absent` and its reason: no connector, a closed market
 * and a symbol at another scale are all ordinary, and the calculator shows nothing for any of them. A 400 only for a
 * symbol or an account id that is not one, and a 404 for an account the journal does not hold.
 *
 * **Whose quote it is, is checked and never assumed**: the terminal must be on the login this account is linked to,
 * and the account's own definition must price the symbol at the scale the terminal quotes it (INSTR-1). The age is
 * the quote's own, on the broker's clock as last measured for that login — the measurements the day sync keeps.
 */
const QuoteQuerySchema = z.strictObject({ account: IdSchema })

export function quoteRoutes(source: QuoteSource, db: Db, now: () => Date = () => new Date()) {
  return new Hono().get('/:symbol', zValidator('query', QuoteQuerySchema), async (c) => {
    const symbol = SymbolSchema.safeParse(c.req.param('symbol'))
    if (!symbol.success) return c.json({ error: 'a symbol the journal can hold is 3 to 12 capital letters and digits' } as const, 400)
    const account = getAccount(db, c.req.valid('query').account)
    if (account === null) return c.json({ error: 'not found' } as const, 404)
    return c.json<QuoteAnswer>(await judgedQuote(source, db, account, symbol.data, now, c.req.raw.signal))
  })
}

/**
 * **A quote for one symbol of one account, judged** — the calculator's line above, and the send dialog's Bid for a price
 * cancel (UX-10C, D-1016), by the one rule: the terminal on this account's login, the symbol at its own scale, and an
 * age from the quote's own time on the measured broker clock. Written nowhere.
 */
export async function judgedQuote(source: QuoteSource, db: Db, account: Account, symbol: string, now: () => Date, signal?: AbortSignal): Promise<QuoteAnswer> {
  const absent = (reason: Extract<QuoteAnswer, { state: 'absent' }>['reason']): QuoteAnswer => ({ state: 'absent', reason })
  // Nothing is asked of the terminal for an account it could not be quoting: linked to no login, or defining no such symbol.
  const login = account.mt5_account_number
  if (login === null) return absent('other-account')
  const definition = getInstrument(db, account.id, symbol)
  if (definition === null) return absent('undefined-symbol')

  const reading = await source.readQuote(symbol, signal)
  if (reading.state === 'absent') return absent(reading.reason)
  if (reading.state === 'unreadable') return absent('unreadable')

  const instant = now()
  const basis = clockBasis(listOffsetsFor(db, account.id, login), null)
  return quoteAnswer({
    quote: reading.quote,
    accountLogin: login,
    definitionScale: definition.price_scale,
    brokerOffsetMinutes: basis?.storedFrom?.offset_minutes ?? null,
    now: instant,
    readAt: nowIsoWithOffset(instant),
  })
}
