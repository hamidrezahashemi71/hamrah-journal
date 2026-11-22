import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { SignalReading, SignalsDayView } from '../../shared/schemas/signal.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { plansOfSignals } from '../repository/signal-plans.ts'
import { listSignalsOfDay } from '../repository/signals.ts'
import type { WithheldWhy } from '../edge-health/outcome-days-pass.ts'
import { signalHistoryOf } from './history.ts'

/**
 * **«سیگنال‌های امروز (سایه)» — one broker day's shadow signals, read** (SIG-A, D-856). GET only: nothing here writes, and
 * nothing a request sends can make a signal — the pass finds them on MetaTrader's bars, and only it writes.
 *
 * `reading` is what the pass last met reading the bars for the account (`OLD_CONNECTOR` — restart it once), so an empty
 * list is never mistaken for a quiet market. Since SIG-HIST-1 (D-1074) every day's signals carry their `history` — the
 * outcome by the declared rule or why there is none, what he did, his trade's own figures — read, never stored.
 */
export const SIGNALS_PATH = '/api/signals'

const Params = z.strictObject({ id: IdSchema, day: LocalDaySchema })

export interface SignalRouteDeps {
  readonly db: Db
  readonly readingOf: (accountId: string) => SignalReading
  /** The daily outcomes pass's last word on the account's withheld signals (D-1073). */
  readonly withheldOf?: (accountId: string) => ReadonlyMap<string, WithheldWhy>
  /** The guard watches this account now. */
  readonly watching?: (accountId: string) => boolean
  readonly now?: () => Date
}

export function signalRoutes({ db, readingOf, withheldOf = () => new Map(), watching = () => false, now = () => new Date() }: SignalRouteDeps) {
  return new Hono()
    .get('/accounts/:id/days/:day', zValidator('param', Params), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const signals = listSignalsOfDay(db, id, day)
      const history = signalHistoryOf(db, id, signals, { now: now(), withheld: withheldOf(id), watching: watching(id) })
      const view: SignalsDayView = { day, signals, reading: readingOf(id), plans: plansOfSignals(db, id, signals.map((signal) => signal.id)), history, currency: account.currency }
      return c.json(view)
    })
}

export type SignalAppType = ReturnType<typeof signalRoutes>
