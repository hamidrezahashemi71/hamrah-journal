import { hc } from 'hono/client'

import type { PlanBuildAnswer, PlanBuildRequest } from '../../../shared/plan-build/facts.ts'
import { localDay } from '../../../shared/time.ts'
import type { GuardSettings, PlanBuildRules } from '../../../shared/schemas/guard-settings.ts'
import type { AiAppType } from '../../../server/http/ai-routes.ts'
import type { LiveAppType } from '../../../server/http/live-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { readTodayContexts } from '../day-context/api.ts'
import { weightInputsOf } from '../day-context/weightInputs.ts'
import { readAlerts, readGuardSettings } from '../live-guard/api.ts'
import type { BuildInputs } from './buildSeed.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * «ساخت #plan»'s two reads at the press (PLAN-3, D-836): the server's facts — the answer from the journal, the bar pack
 * from MetaTrader — and what the sizing panel sizes by, read fresh, never a copy the day view held since it loaded.
 */
const ai = hc<AiAppType>('/api/ai')

export async function readPlanBuild(request: PlanBuildRequest): Promise<PlanBuildAnswer> {
  return unwrap<PlanBuildAnswer>(await ai['plan-build'].$post({ json: request }))
}

export async function readBuildInputs(accountId: string, signal?: AbortSignal): Promise<Omit<BuildInputs, 'instruments'>> {
  const init = signal ?? new AbortController().signal
  const [settings, contexts, alerts] = await Promise.all([readGuardSettings(accountId, init), readTodayContexts(accountId, init), readAlerts(accountId, localDay(), init)])
  const weights = weightInputsOf(accountId, { data: settings, error: null }, { data: contexts, error: null }, alerts.guard)
  return { accountId, settings, weights, guard: alerts.guard }
}

const live = hc<LiveAppType>('/api/live')

/** «قواعد پلن» (PLAN-3): the three stop buffers and K, by their own route. */
export async function savePlanBuildRules(accountId: string, rules: PlanBuildRules): Promise<GuardSettings> {
  return announced(unwrap<GuardSettings>(await live.accounts[':id']['plan-build-rules'].$put({ param: { id: accountId }, json: rules })))
}
