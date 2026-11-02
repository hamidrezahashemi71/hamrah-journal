import fs from 'node:fs'
import path from 'node:path'

import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { Account } from '../../shared/schemas/account.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import { StatsRangeSchema, type CsvAnswer, type StatsExportAnswer, type StatsReport } from '../../shared/schemas/stats.ts'
import { AnalyticsRefused, exportAnalytics } from '../analytics/export.ts'
import { readAnalyticsOn, tablesOf, withReadOnly } from '../analytics/read.ts'
import { folderOf, maskLogin, nameWithoutLogin } from '../domain/day-export/names.ts'
import { statsMarkdown } from '../domain/stats/markdown.ts'
import { statsOf } from '../domain/stats/report.ts'
import { StatsRefused } from '../domain/stats/rows.ts'
import type { FolderPicker } from '../export/pick-folder.ts'
import { writeFolderWhole } from '../export/write-package.ts'
import { getAccount, listAccounts } from '../repository/accounts.ts'
import { exportDays, type ExportDeps } from './day-export.ts'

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
/** Every read reaches back to the account's start: a peak and a carried position need what came before the range. */
const ACCOUNT_START = '0000-01-01'

/** The report of `from`…`to`, from the analytics datasets alone, on a read-only connection. */
export function reportOf({ dbFile }: Pick<StatsDeps, 'dbFile'>, account: Account, from: string, to: string): StatsReport {
  const datasets = withReadOnly(dbFile, (reader) => readAnalyticsOn(reader, { accountId: account.id, from: ACCOUNT_START, to }))
  const mode = account.account_type === 'SIM' ? 'SIM' : 'WORK'
  return statsOf(tablesOf(datasets), { account: { account_id: account.id, mode, currency: account.currency }, from, to })
}

/**
 * **The statistics page's routes** (STATS-1A, D-893 … D-899). Reads only: the report and both exports read ANALYTICS-1's
 * datasets through their one read (`readAnalyticsOn`) on a connection that cannot write; nothing is stored.
 *
 * - `GET  …/accounts/:id?from&to`   the report of a range, by journal day
 * - `POST …/accounts/:id/csv`       «ذخیرهٔ CSV»: his folder from Windows' dialog, then the CLI's own `exportAnalytics`
 *                                   into it — the same bytes, the same refusals (never into `data\`, WORK and SIM apart)
 * - `POST …/accounts/:id/ai-export` «خروجی برای AI», the weekly variant: the range's day packages (`exportDays`) and
 *                                   `stats_<from>_<to>/stats.md` beside them, «اجرای پلن» first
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
        throw cause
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
