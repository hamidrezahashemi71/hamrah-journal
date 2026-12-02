import { hc } from 'hono/client'

import type { DayEnd, DayEndInput } from '../../../shared/schemas/day-end.ts'
import type { DayMoodAppType } from '../../../server/http/day-mood-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { DAY_RULES_CHANGED } from '../day-rules/api.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * «پایان روز» (GREEN-3 D, D-683) — on the day rules' own sub-app, a journal write that reaches nothing of MetaTrader.
 * After it, every view reads today's rules again (`DAY_RULES_CHANGED`), so what an ended day changes shows at once rather
 * than within the minute. **Final for the day** (PAUSE-1 Q1 = B, his ruling of 2026-11-25 17:27; D-1123): there is no undo.
 */
const days = hc<DayMoodAppType>('/api/day-mood')

export async function endDay(accountId: string, input: DayEndInput): Promise<DayEnd> {
  const ended = await unwrap<DayEnd>(await days.accounts[':id']['day-end'].$put({ param: { id: accountId }, json: input }))
  window.dispatchEvent(new Event(DAY_RULES_CHANGED))
  announceDayChanged()
  return ended
}
