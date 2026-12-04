import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { DirectionSchema, IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { SignalActionSchema } from '../../shared/schemas/signal-history.ts'
import { SignalStructureSchema, type SignalTable } from '../../shared/schemas/signal-table.ts'
import type { Signal, SignalReading, SignalsDayView, SignalsRangeView } from '../../shared/schemas/signal.ts'
import { StatsRangeSchema, type CsvAnswer } from '../../shared/schemas/stats.ts'
import { AnalyticsRefused } from '../export/journal-folder.ts'
import type { Db } from '../db/connection.ts'
import type { WithheldWhy } from '../edge-health/outcome-days-pass.ts'
import type { FolderPicker } from '../export/pick-folder.ts'
import { getAccount } from '../repository/accounts.ts'
import { getVoices } from '../repository/guard-settings.ts'
import { plansOfSignals } from '../repository/signal-plans.ts'
import { listSignalsOfDay, listSignalsOfRange } from '../repository/signals.ts'
import { exportShadowSignals } from './csv.ts'
import { signalHistoryOf } from './history.ts'
import { shadowTableOf } from './table.ts'

/**
 * **The shadow signals, read** (SIG-A, D-856; SIG-HIST-1, D-1074 … D-1076). Nothing here writes to the journal, and nothing
 * a request sends can make a signal or an outcome — the passes find them on MetaTrader's bars, and only they write.
 *
 * - `GET /accounts/:id/days/:day` — one broker day's signals, each with its line (`history`: the outcome by the declared
 *   rule or why there is none, what he did, his trade's own figures), the plans made from them, and `reading` — what the
 *   pass last met reading the bars (`OLD_CONNECTOR` — restart it once), so an empty list is never a quiet market.
 * - `GET /accounts/:id/history?from&to` — the same lines over broker days `[from, to]`, «آمار»'s section.
 * - `GET /accounts/:id/table?from&to[&side&structure&hour&action]` — the same lines by structure, taken beside not taken (D-1078).
 * - `POST /accounts/:id/csv` — those lines as one CSV in the folder he picks (`exportShadowSignals`): a file outside the
 *   journal, the day unchanged.
 */
export const SIGNALS_PATH = '/api/signals'

const Params = z.strictObject({ id: IdSchema, day: LocalDaySchema })
const AccountParams = z.strictObject({ id: IdSchema })
const TableQuery = z.strictObject({
  from: LocalDaySchema, to: LocalDaySchema, side: DirectionSchema.optional(), structure: SignalStructureSchema.optional(),
  hour: z.string().regex(/^\d{1,2}$/).transform(Number).refine((hour) => hour <= 23, 'an hour, 0–23').optional(), action: SignalActionSchema.optional(),
})

export interface SignalRouteDeps {
  readonly db: Db
  readonly readingOf: (accountId: string) => SignalReading
  /** The daily outcomes pass's last word on the account's withheld signals (D-1073). */
  readonly withheldOf?: (accountId: string) => ReadonlyMap<string, WithheldWhy>
  /** The guard watches this account now. */
  readonly watching?: (accountId: string) => boolean
  readonly now?: () => Date
  /** The CSV's door: Windows' folder dialog (none in a test run — `folderPickerFor`), where it starts, and what it refuses. */
  readonly csv?: { readonly pickFolder: FolderPicker; readonly exportRoot: string; readonly dataRoot: string; readonly newId: () => string }
}

export function signalRoutes({ db, readingOf, withheldOf = () => new Map(), watching = () => false, now = () => new Date(), csv }: SignalRouteDeps) {
  const linesOf = (accountId: string) => (signals: readonly Signal[]) => signalHistoryOf(db, accountId, signals, { now: now(), withheld: withheldOf(accountId), watching: watching(accountId) })
  return new Hono()
    .get('/accounts/:id/days/:day', zValidator('param', Params), (c) => {
      const { id, day } = c.req.valid('param')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const signals = listSignalsOfDay(db, id, day)
      const view: SignalsDayView = {
        day, signals, reading: readingOf(id), plans: plansOfSignals(db, id, signals.map((signal) => signal.id)), history: linesOf(id)(signals), currency: account.currency,
        notice: getVoices(db, id).signal_notice === 1, // the box's speaker (DESK-NOTIFY-1, D-1136)
      }
      return c.json(view)
    })
    .get('/accounts/:id/history', zValidator('param', AccountParams), zValidator('query', StatsRangeSchema), (c) => {
      const { id } = c.req.valid('param')
      const { from, to } = c.req.valid('query')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      if (from > to) return c.json({ error: `the range starts after it ends: ${from} … ${to}` } as const, 400)
      const signals = listSignalsOfRange(db, id, from, to)
      return c.json({ from, to, signals, history: linesOf(id)(signals), currency: account.currency } satisfies SignalsRangeView)
    })
    .get('/accounts/:id/table', zValidator('param', AccountParams), zValidator('query', TableQuery), (c) => {
      const { id } = c.req.valid('param')
      const { from, to, ...filters } = c.req.valid('query')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      if (from > to) return c.json({ error: `the range starts after it ends: ${from} … ${to}` } as const, 400)
      const signals = listSignalsOfRange(db, id, from, to)
      const lines = new Map(linesOf(id)(signals).map((line) => [line.signal_id, line]))
      const rows = signals.flatMap((signal) => { const line = lines.get(signal.id); return line === undefined ? [] : [{ signal, line }] })
      return c.json({ ...shadowTableOf(rows, filters), currency: account.currency } satisfies SignalTable)
    })
    .post('/accounts/:id/csv', zValidator('param', AccountParams), zValidator('json', StatsRangeSchema), async (c) => {
      const { id } = c.req.valid('param')
      const { from, to } = c.req.valid('json')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      if (from > to) return c.json({ error: `the range starts after it ends: ${from} … ${to}` } as const, 400)
      const picked = csv === undefined ? null : await csv.pickFolder(csv.exportRoot)
      if (csv === undefined || picked === null) return c.json({ ok: false, picked: false } satisfies CsvAnswer)
      try {
        const written = exportShadowSignals({
          db, accountId: id, from, to, exportRoot: picked, tempName: csv.newId(), protectedRoot: csv.dataRoot,
          signals: listSignalsOfRange(db, id, from, to), lines: linesOf(id),
        })
        return c.json({ ok: true, folder: written.folder, rows: written.rows } satisfies CsvAnswer)
      } catch (cause: unknown) {
        if (cause instanceof AnalyticsRefused) return c.json({ ok: false, picked: true, error: cause.message } satisfies CsvAnswer)
        throw cause
      }
    })
}

export type SignalAppType = ReturnType<typeof signalRoutes>
