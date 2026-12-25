import fs from 'node:fs'
import path from 'node:path'

import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { Account } from '../../shared/schemas/account.ts'
import { IdSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { StatsRangeSchema, type CsvAnswer, type StatsExportAnswer, type StatsReport } from '../../shared/schemas/stats.ts'
import type { StatsFailure } from '../../shared/stats-failure.ts'
import { AnalyticsRefused, exportAnalytics } from '../analytics/export.ts'
import { readAnalyticsOn, tablesOf, withReadOnly } from '../analytics/read.ts'
import { folderOf, maskLogin, nameWithoutLogin } from '../domain/day-export/names.ts'
import { dayHeatOf } from '../domain/stats/day-heat.ts'
import { dayResultsOf } from '../domain/stats/day-results.ts'
import { statsMarkdown } from '../domain/stats/markdown.ts'
import { statsOf } from '../domain/stats/report.ts'
import { StatsRefused } from '../domain/stats/rows.ts'
import type { FolderPicker } from '../export/pick-folder.ts'
import { writeFolderWhole } from '../export/write-package.ts'
import { getAccount, listAccounts } from '../repository/accounts.ts'
import { readChallenge } from '../routine/challenge-read.ts'
import { playerOf, twinOf } from '../repository/sim-players.ts'
import { completionOf } from './completion-read.ts'
import { exportDays, type ExportDeps } from './day-export.ts'
import { faultLine } from './error-response.ts'
import { statsFailureOfCause } from './stats-failure.ts'

export interface StatsDeps extends ExportDeps {
  /** The journal's file, opened read-only for each read — as `pnpm export:analytics` opens it (D-898). */
  readonly dbFile: string
  /** «ذخیرهٔ CSV»'s folder dialog (`folderPickerFor`); a test passes its own. */
  readonly pickFolder: FolderPicker
  /** His local day now (`localDay()`): the CSV folder's name when no range names one — the CLI's own argument. */
  readonly today: () => string
  /** The journal's own data folder, which no export is written into — this server's, not only his default (m3). */
  readonly dataRoot: string
}

const Params = z.strictObject({ id: IdSchema })
const DayParams = z.strictObject({ id: IdSchema, day: LocalDaySchema })
/** Every read reaches back to the account's start: a peak and a carried position need what came before the range. */
const ACCOUNT_START = '0000-01-01'

const whoOfAccount = (account: Account) => ({ account_id: account.id, mode: account.account_type === 'SIM' ? 'SIM' as const : 'WORK' as const, currency: account.currency })

/**
 * **His SIM account and the mechanical player's twin, from either side** (SIM-4, `sim_players`) — what «مکانیکی در برابر
 * من» compares. Null for a WORK account, a SIM account whose player was never switched on, or a twin whose account of
 * his was deleted (`of_account_id` NULL): the block then says what it compares, and shows nothing.
 */
function pairOf(db: StatsDeps['db'], account: Account): { mine: Account; player: Account } | null {
  if (account.account_type !== 'SIM') return null
  const marker = playerOf(db, account.id)
  if (marker !== null) {
    const mine = marker.of_account_id === null ? null : getAccount(db, marker.of_account_id)
    return mine === null ? null : { mine, player: account }
  }
  const twin = twinOf(db, account.id)
  const player = twin === null ? null : getAccount(db, twin.account_id)
  return player === null ? null : { mine: account, player }
}

/**
 * The report of `from`…`to`, from the analytics datasets alone, on a read-only connection. For a SIM account in a pair,
 * the other side's datasets are read after it on the same connection — each side its own read, never one merged
 * dataset (scope-warden's cut: no one-snapshot reader for the pair) — and handed to «مکانیکی در برابر من» alone.
 */
export function reportOf({ db, dbFile }: Pick<StatsDeps, 'db' | 'dbFile'>, account: Account, from: string, to: string): StatsReport {
  const pair = pairOf(db, account)
  return withReadOnly(dbFile, (reader) => {
    const read = (one: Account) => tablesOf(readAnalyticsOn(reader, { accountId: one.id, from: ACCOUNT_START, to }))
    const tables = read(account)
    const side = (one: Account) => ({ account: whoOfAccount(one), tables: one.id === account.id ? tables : read(one) })
    return statsOf(tables, { account: whoOfAccount(account), from, to }, pair === null ? null : { mine: side(pair.mine), player: side(pair.player) })
  })
}

/**
 * **The statistics page's routes** (STATS-1A, D-893 … D-899). Reads only: the report and both exports read ANALYTICS-1's
 * datasets through their one read (`readAnalyticsOn`) on a connection that cannot write; nothing is stored.
 *
 * - `GET  …/accounts/:id?from&to`   the report of a range, by journal day
 * - `GET  …/accounts/:id/days/:day` «کارنامهٔ روز»: one day's results, counted by the report's own functions (D-1155)
 * - `GET  …/accounts/:id/days?from&to` «نقشهٔ عملکرد»: every day of a range by that same count (HEATMAP-1, D-1232)
 * - `POST …/accounts/:id/csv`       «ذخیرهٔ CSV»: his folder from Windows' dialog, then the CLI's own `exportAnalytics`
 *                                   into it — the same bytes, the same refusals (never into `data\`, WORK and SIM apart)
 * - `POST …/accounts/:id/ai-export` «خروجی برای AI», the weekly variant: the range's day packages (`exportDays`) and
 *                                   `stats_<from>_<to>/stats.md` beside them, «اجرای پلن» first
 * - `GET  …/accounts/:id/completion?from&to` «تکمیل داده‌ها» (PLAYS-1B): the range's cards with no play, the same read
 * - `GET  …/accounts/:id/challenge` the 30-day one-setup challenge (SMB7-C), through the same readers
 */
export function statsRoutes(deps: StatsDeps) {
  const { db } = deps
  const accountOf = (id: string): Account | null => getAccount(db, id)
  return new Hono()
    .get('/accounts/:id', zValidator('param', Params), zValidator('query', StatsRangeSchema), (c) => {
      const account = accountOf(c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { from, to } = c.req.valid('query')
      if (from > to) return c.json({ error: 'from is after to' } as const, 400)
      try {
        return c.json(reportOf(deps, account, from, to))
      } catch (cause: unknown) {
        if (cause instanceof StatsRefused) return c.json({ error: cause.message }, 409)
        // B3 (D-981): a named failure for the page, the cause and its stack for the log — never a bare «internal error».
        const failure = statsFailureOfCause(cause)
        console.error(`${faultLine('GET', c.req.path, cause instanceof Error ? cause : new Error(String(cause)))}\n  → ${failure}`)
        return c.json({ error: failure } satisfies { error: StatsFailure }, 500)
      }
    })
    /**
     * «کارنامهٔ روز» (DAY-STATS-1 C1, D-1155): one journal day's results by the report's own functions (`dayResultsOf`) —
     * a read of that day's datasets alone, on its own read-only connection; its money as it is, the veil the page's.
     */
    .get('/accounts/:id/days/:day', zValidator('param', DayParams), (c) => {
      const { id, day } = c.req.valid('param')
      const account = accountOf(id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      try {
        return c.json(withReadOnly(deps.dbFile, (reader) =>
          dayResultsOf(tablesOf(readAnalyticsOn(reader, { accountId: account.id, from: day, to: day })), { account: whoOfAccount(account), day })))
      } catch (cause: unknown) {
        if (cause instanceof StatsRefused) return c.json({ error: cause.message }, 409)
        // As the report's read (B3, D-981): a named failure for the page, the cause and its stack for the log.
        const failure = statsFailureOfCause(cause)
        console.error(`${faultLine('GET', c.req.path, cause instanceof Error ? cause : new Error(String(cause)))}\n  → ${failure}`)
        return c.json({ error: failure } satisfies { error: StatsFailure }, 500)
      }
    })
    /**
     * «نقشهٔ عملکرد» (HEATMAP-1, D-1232): the range's days, each by «کارنامهٔ روز»'s own count, and the range's sums by the
     * report's — one read of the range's datasets on its own read-only connection. The veil is the page's.
     */
    .get('/accounts/:id/days', zValidator('param', Params), zValidator('query', StatsRangeSchema), (c) => {
      const account = accountOf(c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { from, to } = c.req.valid('query')
      if (from > to) return c.json({ error: 'from is after to' } as const, 400)
      try {
        return c.json(withReadOnly(deps.dbFile, (reader) =>
          dayHeatOf(tablesOf(readAnalyticsOn(reader, { accountId: account.id, from, to })), { account: whoOfAccount(account), from, to })))
      } catch (cause: unknown) {
        if (cause instanceof StatsRefused) return c.json({ error: cause.message }, 409)
        // As the report's read (B3, D-981): a named failure for the page, the cause and its stack for the log.
        const failure = statsFailureOfCause(cause)
        console.error(`${faultLine('GET', c.req.path, cause instanceof Error ? cause : new Error(String(cause)))}\n  → ${failure}`)
        return c.json({ error: failure } satisfies { error: StatsFailure }, 500)
      }
    })
    .post('/accounts/:id/csv', zValidator('param', Params), zValidator('json', StatsRangeSchema), async (c) => {
      const account = accountOf(c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { from, to } = c.req.valid('json')
      const picked = await deps.pickFolder(deps.exportRoot)
      if (picked === null) return c.json({ ok: false, picked: false } satisfies CsvAnswer)
      try {
        const written = withReadOnly(deps.dbFile, (reader) =>
          exportAnalytics({ db: reader, exportRoot: picked, accountId: account.id, from, to, today: deps.today(), tempName: deps.newId(), protectedRoot: deps.dataRoot }))
        return c.json({ ok: true, folder: written.folder, rows: written.rows } satisfies CsvAnswer)
      } catch (cause: unknown) {
        if (cause instanceof AnalyticsRefused) return c.json({ ok: false, picked: true, error: cause.message } satisfies CsvAnswer)
        throw cause
      }
    })
    .post('/accounts/:id/ai-export', zValidator('param', Params), zValidator('json', StatsRangeSchema), (c) => {
      const account = accountOf(c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { from, to } = c.req.valid('json')
      return c.json(exportWeek(deps, account, from, to))
    })
    /**
     * «تکمیل داده‌ها» (PLAYS-1B item 1, D-996): the range's cards with no play, as the datasets draw them — a read, on its
     * own connection; the press is `POST /api/plays/accounts/:id/tag` with `with_plan`.
     */
    .get('/accounts/:id/completion', zValidator('param', Params), zValidator('query', StatsRangeSchema), (c) => {
      const account = accountOf(c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { from, to } = c.req.valid('query')
      if (from > to) return c.json({ error: 'from is after to' } as const, 400)
      try {
        return c.json(completionOf(deps.dbFile, account, from, to))
      } catch (cause: unknown) {
        if (cause instanceof StatsRefused) return c.json({ error: cause.message }, 409)
        // As the report's read (B3, D-981): a named failure for the page, the cause and its stack for the log.
        const failure = statsFailureOfCause(cause)
        console.error(`${faultLine('GET', c.req.path, cause instanceof Error ? cause : new Error(String(cause)))}\n  → ${failure}`)
        return c.json({ error: failure } satisfies { error: StatsFailure }, 500)
      }
    })
    /** The 30-day one-setup challenge's line atop the page (SMB7-C, R4) — a read; off answers `OFF`. */
    .get('/accounts/:id/challenge', zValidator('param', Params), (c) => {
      const account = accountOf(c.req.valid('param').id)
      return account === null ? c.json({ error: 'not found' } as const, 404) : c.json(readChallenge(deps, account, deps.today()))
    })
}

/**
 * The range's report first — a refusal writes nothing (data-integrity-reviewer, m2) — then its day packages, then its
 * `stats.md` in a folder of its own beside them, written whole (D-899).
 */
function exportWeek(deps: StatsDeps, account: Account, from: string, to: string): StatsExportAnswer {
  let report: StatsReport
  try {
    report = reportOf(deps, account, from, to)
  } catch (cause: unknown) {
    if (cause instanceof StatsRefused) return { ok: false, error: cause.message }
    throw cause
  }
  const days = exportDays(deps, account, from, to)
  if (!days.ok || deps.exportRoot === null) return days.ok ? { ok: false, error: 'no export folder is configured for this journal' } : days
  const alias = folderOf(account, listAccounts(deps.db))
  const name = `stats_${from}_${to}`
  const markdown = statsMarkdown(report, { accountName: nameWithoutLogin(account.name, account.mt5_account_number), maskedLogin: maskLogin(account.mt5_account_number) })
  const parent = path.join(path.resolve(deps.exportRoot), alias)
  fs.mkdirSync(parent, { recursive: true })
  writeFolderWhole(parent, name, deps.newId(), (temporary) => { fs.writeFileSync(path.join(temporary, 'stats.md'), markdown, 'utf8') })
  return { ok: true, stats: path.join(alias, name), written: days.written, skipped: days.skipped }
}

export const STATS_PATH = '/api/stats'

export function mountStats(app: Hono, deps: StatsDeps): void {
  app.route(STATS_PATH, statsRoutes(deps))
}

export type StatsAppType = ReturnType<typeof statsRoutes>
