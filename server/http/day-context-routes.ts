import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { maySetContext } from '../../shared/day-context/may-set.ts'
import { bucketRows, suggestion, type ClosedTrade } from '../../shared/day-context/v2.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { DayContextInputSchema, type DayContextsView } from '../../shared/schemas/day-context.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import { tradeOutcome } from '../../shared/trade-outcome.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listLiveCardsFrom } from '../repository/card-batch.ts'
import { addDayContext, listDayContexts, listDayContextsBetween } from '../repository/day-contexts.ts'
import { listInstruments } from '../repository/instruments.ts'
import { isTrade } from '../domain/day-review/input.ts'
import { accountBrokerDay } from './account-broker-day.ts'

/**
 * **«کانتکست روز» — the day's context, read and set** (CTX-1, D-559).
 *
 * - **Only the current broker day takes a call** (`maySetContext`, owner's ruling): the account's broker day by its
 *   measured clock; his own local day for an account bound to no login — it still sizes in the calculator, and its
 *   "today" is his. A login whose clock was never measured has no broker day yet, and is refused (`NO_CLOCK`): a call
 *   filed under his day would be one the guard, which reads by the broker's day, never sees (`data-integrity-reviewer`).
 * - **A change is a new row**: the earlier call stays, because a fill made before it is judged by it.
 * - The instant is the server's own clock at the request, never one the browser sends.
 */
export const DAY_CONTEXT_PATH = '/api/day-context'

const Params = z.strictObject({ id: IdSchema, day: LocalDaySchema })

export function dayContextRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  /** Null: bound to a login whose clock was never measured — no broker day to name. */
  const currentDay = (account: Account, instant: Date): string | null =>
    account.mt5_account_number === null ? localDay(instant) : accountBrokerDay(db, account, instant)

  const verdictOf = (account: Account, day: string, instant: Date): 'OK' | 'NOT_TODAY' | 'NO_CLOCK' => {
    const today = currentDay(account, instant)
    return today === null ? 'NO_CLOCK' : maySetContext(day, today)
  }

  const viewOf = (account: Account, day: string, instant: Date): DayContextsView => {
    const verdict = verdictOf(account, day, instant)
    return { day, rows: listDayContexts(db, account.id, day), refused: verdict === 'OK' ? null : verdict }
  }

  /** Every closed #trade of the account that has an R, as v2 reads it — R is the card's own (`tradeOutcome`). */
  const closedTrades = (accountId: string): ClosedTrade[] => {
    const cards = listLiveCardsFrom(db, accountId, '0000-01-01')
    const instruments = listInstruments(db, accountId)
    return cards.filter(isTrade).flatMap((trade) => {
      if (trade.direction === null) return []
      const outcome = tradeOutcome(trade, cards.filter((card) => card.settles_card_id === trade.id), definitionFor(instruments, trade.symbol) ?? undefined)
      return outcome.state === 'closed' && outcome.r_hundredths !== null
        ? [{ direction: trade.direction, day: trade.day, occurred_at: trade.occurred_at, r_hundredths: outcome.r_hundredths }]
        : []
    })
  }

  return new Hono()
    /**
     * «پیشنهاد از آمار» (v2, D-563): per bucket, the weight his own closed trades suggest and the two counts that gate
     * it. Computation only — nothing is stored, nothing is applied; the Settings form offers it beside his v1 weight.
     */
    .get('/accounts/:id/suggestion', zValidator('param', z.strictObject({ id: IdSchema })), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const rows = bucketRows(closedTrades(account.id), listDayContextsBetween(db, account.id, '0000-01-01', '9999-12-31'))
      return c.json({ RANGE: suggestion(rows, 'RANGE'), AGAINST: suggestion(rows, 'AGAINST') })
    })
    /** The current day's calls, by the server's own clock — what the calculator and the sizing panel size by. */
    .get('/accounts/:id/today', zValidator('param', z.strictObject({ id: IdSchema })), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      return c.json(viewOf(account, currentDay(account, instant) ?? localDay(instant), instant))
    })
    .get('/accounts/:id/days/:day', zValidator('param', Params), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(viewOf(account, day, now()))
    })
    .post('/accounts/:id/days/:day', zValidator('param', Params), zValidator('json', DayContextInputSchema), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const instant = now()
      const verdict = verdictOf(account, day, instant)
      if (verdict !== 'OK') return c.json({ refused: verdict } as const, 409)
      const input = c.req.valid('json')
      addDayContext(db, { id: newId(), account_id: account.id, day, context: input.context, set_at: nowIsoWithOffset(instant), note: input.note })
      return c.json(viewOf(account, day, instant))
    })
}

export type DayContextAppType = ReturnType<typeof dayContextRoutes>
