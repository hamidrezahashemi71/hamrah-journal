import type { Ceiling } from '../../../shared/live-guard/ceiling.ts'
import { todaysCeiling, useDayGuard, type CeilingRead } from '../live-guard/index.ts'

export type { Ceiling, CeilingRead }

/**
 * **The guard's ceiling, handed to the plan form as «پنل»'s lots are** (SIZE-CEIL-1, D-1255): through this door, as the size a new
 * plan is proposed at. No card's code names the guard (`two-risk-measures.test.ts`): what a card records is its own stop's risk.
 */
export function useNewPlanCeiling(accountId: string): (symbol: string) => CeilingRead {
  const guard = useDayGuard()
  return (symbol) => todaysCeiling(guard, accountId, symbol)
}
