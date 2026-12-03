import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { parseStatus, type IndicatorStatus } from '../../shared/chart-indicator/status.ts'
import { IndicatorOverridesWriteSchema } from '../../shared/schemas/chart-indicator.ts'
import { CHART_LEVELS_CEILING, ChartLevelsWriteSchema } from '../../shared/schemas/chart-level.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import type { IndicatorStore } from '../plan-chart/indicator-store.ts'
import { getAccount } from '../repository/accounts.ts'
import { listLevelsOnFile } from '../repository/chart-levels.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { StatusReader } from './files.ts'
import { writeLevels } from './levels-write.ts'

/**
 * **His levels and «اندیکاتور» — the four routes** (CHART-1, the plan's §8; D-1129), under `/api/plan-chart` beside the
 * plan-chart switch, behind the request rule (`ALL /*`, C16) as every route. Mounted by the module's one door
 * (`mountPlanLines`), because the level write needs the pass's `writeAccount` — never from `createApp`, which is core.
 *
 * - `GET  /accounts/:id/levels` — what each symbol's file carries now (the header's day, and his kept ones), the day, and
 *   the ceiling (the parser's `room` is the ceiling less what a symbol carries).
 * - `POST /accounts/:id/levels` — one write of explicit operations (`writeLevels`); **the file is written before the
 *   answer** (`writeAccount`): `file` is `written`, `pending` (a write failed — the stored rows stand, the next tick puts
 *   it right; never a 500, data-integrity-reviewer's MAJOR 4 on the plan) or `none` (this journal writes no file for it).
 *   A refusal is 409 with its reason, and nothing is written. A paused or stopped day refuses nothing: levels are a display.
 * - `GET  /accounts/:id/indicator` — his overrides, and what each chart of the account's login says about itself.
 * - `PUT  /indicator` — his whole set of overrides (`chart-indicator.json`), then every settings file written at once.
 */
const AccountParam = z.strictObject({ id: IdSchema })

/** A chart's status, as the tab reads it: what it says, and how long ago it said it. */
export interface ChartStatus extends IndicatorStatus {
  readonly age_ms: number
}

export function levelRoutes(deps: {
  readonly db: Db
  readonly now: () => Date
  /** The pass's two writes (`pass.ts`) — named here by shape, so the door that mounts these routes is not imported back. */
  readonly pass: { tick(now: Date): void; writeAccount(accountId: string, now: Date): 'written' | 'pending' | 'none' }
  readonly store: IndicatorStore
  /** The prep folder's files, null when this journal reads none (not his, or the simulator). */
  readonly files: StatusReader | null
}) {
  const { db, now, pass, store, files } = deps
  return new Hono()
    .get('/accounts/:id/levels', zValidator('param', AccountParam), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const day = headerCallDay(db, account, now())
      const symbols = listInstruments(db, account.id).map(({ symbol, price_scale }) => ({
        symbol, price_scale, rows: day === null ? [] : listLevelsOnFile(db, account.id, symbol, day),
      }))
      return c.json({ day, ceiling: CHART_LEVELS_CEILING, symbols })
    })
    .post('/accounts/:id/levels', zValidator('param', AccountParam), zValidator('json', ChartLevelsWriteSchema), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const write = c.req.valid('json')
      const instant = now()
      const written = writeLevels(db, account, write, instant)
      if ('refused' in written) return c.json(written, 409)
      return c.json({ symbol: write.symbol, day: write.day, rows: written.rows, file: pass.writeAccount(account.id, instant) })
    })
    .get('/accounts/:id/indicator', zValidator('param', AccountParam), (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const login = account.mt5_account_number
      const instant = now().getTime()
      const charts: ChartStatus[] = []
      for (const file of login === null || files === null ? [] : files.statuses(login)) {
        const status = parseStatus(file.text)
        if (status !== null && status.login === login) charts.push({ ...status, age_ms: Math.max(0, Math.round(instant - file.writtenMs)) })
      }
      return c.json({ overrides: store.read(), charts })
    })
    .put('/indicator', zValidator('json', IndicatorOverridesWriteSchema), (c) => {
      store.write(c.req.valid('json').overrides)
      try {
        pass.tick(now()) // every bound login's settings file now, not at the next tick — byte-compared, so nothing else moves
      } catch (cause: unknown) {
        // His set is kept; the loop's tick writes the files. Never a 500 for a saved set (data-integrity-reviewer's minor 3).
        console.error(`plan-lines: the settings files wait for the next tick — ${cause instanceof Error ? cause.message : String(cause)}`)
      }
      return c.json({ overrides: store.read() })
    })
}

/** The four routes' type, for the panel's typed client (`client/features/plan-lines/chartApi.ts`) — a type, no server code bundled. */
export type LevelRoutesType = ReturnType<typeof levelRoutes>
