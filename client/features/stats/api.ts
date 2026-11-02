import { hc } from 'hono/client'

import type { StatsAppType } from '../../../server/http/stats-routes.ts'
import type { CsvAnswer, StatsExportAnswer, StatsReport } from '../../../shared/schemas/stats.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * The statistics page's three calls (STATS-1A, D-893): the report — a read, re-read whenever the range or the account
 * changes — and the two exports, which write files outside the journal and change nothing the day view shows.
 */
const stats = hc<StatsAppType>('/api/stats')

export async function readStats(accountId: string, from: string, to: string, signal: AbortSignal): Promise<StatsReport> {
  return unwrap<StatsReport>(await stats.accounts[':id'].$get({ param: { id: accountId }, query: { from, to } }, { init: { signal } }))
}

export async function saveCsv(accountId: string, from: string, to: string): Promise<CsvAnswer> {
  return unwrap<CsvAnswer>(await stats.accounts[':id'].csv.$post({ param: { id: accountId }, json: { from, to } }))
}

export async function exportWeek(accountId: string, from: string, to: string): Promise<StatsExportAnswer> {
  return unwrap<StatsExportAnswer>(await stats.accounts[':id']['ai-export'].$post({ param: { id: accountId }, json: { from, to } }))
}
