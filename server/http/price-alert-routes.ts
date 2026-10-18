import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { clockBasis } from '../../shared/clock-history.ts'
import { approachFrom, refusalAtSetting, type Refusal } from '../../shared/price-alerts/judge.ts'
import { decimalProblem, parsePriceToScaled } from '../../shared/price.ts'
import { quoteAnswer, type PresentQuote } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { PriceAlertInputSchema, type PriceAlert } from '../../shared/schemas/price-alert.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { accountBrokerDay } from './account-broker-day.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getCard } from '../repository/cards.ts'
import { getInstrument } from '../repository/instruments.ts'
import { createPriceAlert, deletePriceAlert, expirePriceAlert, getPriceAlert, listPriceAlerts, rearmPriceAlert } from '../repository/price-alerts.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'

/**
 * **«هشدار قیمت» — his price alerts, set, listed, re-armed and deleted** (5L-D part B, D-551).
 *
 * - **The symbol must be one of the account's own instruments**, and the level is read at that instrument's scale with
 *   no float (`parsePriceToScaled`) — the same refusal a card's price box gives.
 * - **"Expires at the broker day end" needs the broker's day**, so an account whose broker clock was never measured
 *   cannot have one yet, and is told why.
 * - **The price now is read when it can be** (`GET /quote`, the calculator's own route rules): a one-sided alert set
 *   beyond its own level is refused, and an `either` alert learns its side. With no quote — MetaTrader closed — it is
 *   set all the same, and its side is learned on the guard's first look.
 * - Nothing here fires anything: the guard's tick does (`server/live/prices.ts`).
 */
export type PriceAlertRefusal = Refusal | 'unknown-symbol' | 'bad-price' | 'no-clock' | 'not-armable' | 'not-expirable'

export function priceAlertRoutes({ db, quotes, now, newId }: { db: Db; quotes: QuoteSource; now: () => Date; newId: () => string }) {
  async function priceNow(account: Account, symbol: string, scale: number, instant: Date, signal: AbortSignal): Promise<PresentQuote | null> {
    if (account.mt5_account_number === null) return null
    const reading = await quotes.readQuote(symbol, signal)
    if (reading.state !== 'present') return null
    const offset = clockBasis(listOffsetsFor(db, account.id, account.mt5_account_number), null)?.storedFrom?.offset_minutes ?? null
    const answer = quoteAnswer({ quote: reading.quote, accountLogin: account.mt5_account_number, definitionScale: scale, brokerOffsetMinutes: offset, now: instant, readAt: nowIsoWithOffset(instant) })
    return answer.state === 'present' ? answer : null
  }

  return new Hono()
    .get('/accounts/:id', (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(listPriceAlerts(db, id))
    })
    .post('/accounts/:id', zValidator('json', PriceAlertInputSchema), async (c) => {
      const account = getAccount(db, c.req.param('id'))
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const input = c.req.valid('json')
      const refuse = (reason: PriceAlertRefusal) => c.json({ refused: reason } as const, 409)

      const definition = getInstrument(db, account.id, input.symbol)
      if (definition === null) return refuse('unknown-symbol')
      if (decimalProblem(input.price, definition.price_scale) !== null) return refuse('bad-price')
      const level = parsePriceToScaled(input.price, definition.price_scale)
      if (level <= 0) return refuse('bad-price')
      if (input.card_id !== null && getCard(db, input.card_id)?.account_id !== account.id) return c.json({ error: 'not found' } as const, 404)

      const instant = now()
      const brokerDay = accountBrokerDay(db, account, instant)
      if (brokerDay === null) return refuse('no-clock')
      const quote = await priceNow(account, input.symbol, definition.price_scale, instant, c.req.raw.signal)
      if (quote !== null) {
        const refusal = refusalAtSetting(input.direction, level, quote)
        if (refusal !== null) return refuse(refusal)
      }
      const seen = quote === null ? null : approachFrom(input.direction, level, quote)
      const approach = input.direction === 'up' ? 'from_below' : input.direction === 'down' ? 'from_above' : seen === 'at-level' ? null : seen

      const alert: PriceAlert = {
        id: newId(), account_id: account.id, symbol: input.symbol, price_scaled: level, price_scale: definition.price_scale, direction: input.direction,
        approach, note: input.note, card_id: input.card_id, multi_day: input.multi_day ? 1 : 0, state: 'armed', armed_count: 1, armed_broker_day: brokerDay,
        fired_at: null, fired_quote_scaled: null, created_at: nowIsoWithOffset(instant),
      }
      createPriceAlert(db, alert)
      return c.json(alert, 201)
    })
    /** Armed again from today, after it fired or expired. An armed alert is left as it is. */
    .post('/accounts/:id/:alertId/rearm', async (c) => {
      const account = getAccount(db, c.req.param('id'))
      const alert = getPriceAlert(db, c.req.param('alertId'))
      if (account === null || alert === null || alert.account_id !== account.id) return c.json({ error: 'not found' } as const, 404)
      const refuse = (reason: PriceAlertRefusal) => c.json({ refused: reason } as const, 409)
      if (alert.state === 'armed') return refuse('not-armable')

      const instant = now()
      const brokerDay = accountBrokerDay(db, account, instant)
      if (brokerDay === null) return refuse('no-clock')
      const quote = await priceNow(account, alert.symbol, alert.price_scale, instant, c.req.raw.signal)
      if (quote !== null) {
        const refusal = refusalAtSetting(alert.direction, alert.price_scaled, quote)
        if (refusal !== null) return refuse(refusal)
      }
      const seen = quote === null ? null : approachFrom(alert.direction, alert.price_scaled, quote)
      rearmPriceAlert(db, alert.id, brokerDay, seen === null || seen === 'at-level' ? null : seen)
      return c.json(getPriceAlert(db, alert.id))
    })
    /**
     * «منقضی کردن» (D-575): an armed alert ended by him — judged no more, kept in the list. One that already fired or
     * expired is refused, never rewritten: a fired alert keeps its facts.
     */
    .post('/accounts/:id/:alertId/expire', (c) => {
      const account = getAccount(db, c.req.param('id'))
      const alert = getPriceAlert(db, c.req.param('alertId'))
      if (account === null || alert === null || alert.account_id !== account.id) return c.json({ error: 'not found' } as const, 404)
      if (expirePriceAlert(db, account.id, alert.id) === 0) return c.json({ refused: 'not-expirable' satisfies PriceAlertRefusal } as const, 409)
      return c.json(getPriceAlert(db, alert.id))
    })
    .delete('/accounts/:id/:alertId', (c) => {
      const removed = deletePriceAlert(db, c.req.param('id'), c.req.param('alertId'))
      return removed === 0 ? c.json({ error: 'not found' } as const, 404) : c.body(null, 204)
    })
}

export const PRICE_ALERTS_PATH = '/api/price-alerts'
export type PriceAlertAppType = ReturnType<typeof priceAlertRoutes>
