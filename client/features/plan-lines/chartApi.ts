import { hc } from 'hono/client'

import type { ChartLevelRow, ChartLevelsWrite } from '../../../shared/schemas/chart-level.ts'
import type { IndicatorOverrides } from '../../../shared/schemas/chart-indicator.ts'
import type { LevelRoutesType } from '../../../server/plan-lines/level-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import type { ChartStatusRead } from './levels/drawn.ts'

/**
 * **His levels and «اندیکاتور»'s reads and writes** (CHART-1, the plan's §8; D-1133) — the module's four routes under
 * `/api/plan-chart`, mounted by its own door (`mountPlanLines`), so typed from their own sub-app as every module's are.
 *
 * Neither write is announced on the day's bus: nothing the day view reads changes (the levels have their own table and
 * file, the overrides their own file); the tab that wrote reads itself again (`day-changed.test.ts` names both).
 */
const chart = hc<LevelRoutesType>('/api/plan-chart')

/** What each symbol's file carries now — the header's day (null: a clockless account, no file), and the ceiling. */
export interface LevelsRead {
  readonly day: string | null
  readonly ceiling: number
  readonly symbols: readonly { readonly symbol: string; readonly price_scale: number; readonly rows: readonly ChartLevelRow[] }[]
}

export async function readLevels(accountId: string, signal: AbortSignal | null = null): Promise<LevelsRead> {
  return unwrap<LevelsRead>(await chart.accounts[':id'].levels.$get({ param: { id: accountId } }, { init: { signal } }))
}

/** A write's answer: the rows the file carries now and whether the file was written — or the whole write refused. */
export type LevelWriteAnswer =
  | { readonly rows: readonly ChartLevelRow[]; readonly file: 'written' | 'pending' | 'none' }
  | { readonly refused: string }

export async function writeLevels(accountId: string, write: ChartLevelsWrite): Promise<LevelWriteAnswer> {
  const response = await chart.accounts[':id'].levels.$post({ param: { id: accountId }, json: write })
  if (response.status === 409) {
    const body: unknown = await response.json()
    if (typeof body === 'object' && body !== null && 'refused' in body && typeof body.refused === 'string') return { refused: body.refused }
  }
  return unwrap<LevelWriteAnswer>(response)
}

/** His overrides, and what each chart of the account's login says about itself. */
export interface IndicatorRead {
  readonly overrides: IndicatorOverrides
  readonly charts: readonly ChartStatusRead[]
}

export async function readIndicator(accountId: string, signal: AbortSignal | null = null): Promise<IndicatorRead> {
  return unwrap<IndicatorRead>(await chart.accounts[':id'].indicator.$get({ param: { id: accountId } }, { init: { signal } }))
}

/** His whole set of overrides — the journal keeps what it is given and writes every bound login's settings file at once. */
export async function saveIndicator(overrides: IndicatorOverrides): Promise<{ readonly overrides: IndicatorOverrides }> {
  return unwrap<{ readonly overrides: IndicatorOverrides }>(await chart.indicator.$put({ json: { overrides } }))
}
