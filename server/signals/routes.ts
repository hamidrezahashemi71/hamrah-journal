import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { SignalReading, SignalsDayView } from '../../shared/schemas/signal.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { plansOfSignals } from '../repository/signal-plans.ts'
import { listSignalsOfDay } from '../repository/signals.ts'

/**
 * **«سیگنال‌های امروز (سایه)» — one broker day's shadow signals, read** (SIG-A, D-856). GET only: nothing here writes, and
 * nothing a request sends can make a signal — the pass finds them on MetaTrader's bars, and only it writes.
 *
 * `reading` is what the pass last met reading the bars for the account (`OLD_CONNECTOR` — restart it once), so an empty
 * list is never mistaken for a quiet market.
 */
export const SIGNALS_PATH = '/api/signals'

const Params = z.strictObject({ id: IdSchema, day: LocalDaySchema })

export function signalRoutes({ db, readingOf }: { db: Db; readingOf: (accountId: string) => SignalReading }) {
  return new Hono()
    .get('/accounts/:id/days/:day', zValidator('param', Params), (c) => {
      const { id, day } = c.req.valid('param')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      const signals = listSignalsOfDay(db, id, day)
      const view: SignalsDayView = { day, signals, reading: readingOf(id), plans: plansOfSignals(db, id, signals.map((signal) => signal.id)) }
      return c.json(view)
    })
}

export type SignalAppType = ReturnType<typeof signalRoutes>
