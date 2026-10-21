import { hc } from 'hono/client'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { DayMoodAppType } from '../../../server/http/day-mood-routes.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **Today's two day rules for an account** (GREEN-2, D-666) — Q1's gate and G8's balance switch, on the mood's own
 * sub-app: they are read from the moods and the account's settings, and nothing here reaches MetaTrader.
 */
const moods = hc<DayMoodAppType>('/api/day-mood')

/** Said on the window after «قوانین روز» is saved, so every view reads the rules again. */
export const DAY_RULES_CHANGED = 'hamrah:day-rules'

export async function readDayRulesToday(accountId: string, signal: AbortSignal): Promise<DayRulesToday> {
  return unwrap<DayRulesToday>(await moods.accounts[':id'].today.$get({ param: { id: accountId } }, { init: { signal } }))
}
