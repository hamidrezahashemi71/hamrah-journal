import type { StalePlanMode } from '../../../shared/schemas/exec-settings.ts'
import type { PlanSweep, StalePlan, SweepChoice } from '../../../shared/schemas/plan-sweep.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/** «پلن‌های باز دیروز» (PLAN-SWEEP): yesterday's open plans for the account, and his answer for each (`plans.ts`). */
export interface StalePlans {
  readonly today: string | null
  readonly mode: StalePlanMode
  readonly plans: readonly StalePlan[]
}

export async function readStalePlans(accountId: string, signal: AbortSignal): Promise<StalePlans> {
  return unwrap<StalePlans>(await api.api.accounts[':id']['stale-plans'].$get({ param: { id: accountId } }, { init: { signal } }))
}

export async function answerStalePlans(accountId: string, choices: readonly { card_id: string; choice: SweepChoice }[]): Promise<PlanSweep[]> {
  return announced(unwrap<PlanSweep[]>(await api.api.accounts[':id']['stale-plans'].$post({ param: { id: accountId }, json: { choices: [...choices] } })))
}
