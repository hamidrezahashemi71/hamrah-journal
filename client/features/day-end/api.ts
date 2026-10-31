import { hc } from 'hono/client'

import type { DayEnd, DayEndInput } from '../../../shared/schemas/day-end.ts'
import type { DayMoodAppType } from '../../../server/http/day-mood-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { DAY_RULES_CHANGED } from '../day-rules/api.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * «پایان روز» and its undo (GREEN-3 D, D-683) — on the day rules' own sub-app, a journal write that reaches nothing of
 * MetaTrader. After either, every view reads today's rules again (`DAY_RULES_CHANGED`), so the sizing panel's
 * «روز تمام شده» row appears or goes at once rather than within the minute.
 */
const days = hc<DayMoodAppType>('/api/day-mood')

export async function endDay(accountId: string, input: DayEndInput): Promise<DayEnd> {
  const ended = await unwrap<DayEnd>(await days.accounts[':id']['day-end'].$put({ param: { id: accountId }, json: input }))
  window.dispatchEvent(new Event(DAY_RULES_CHANGED))
  announceDayChanged()
  return ended
}

export async function undoDayEnd(accountId: string): Promise<void> {
  const response = await days.accounts[':id']['day-end'].$delete({ param: { id: accountId } })
  if (!response.ok) await unwrap<never>(response)
  window.dispatchEvent(new Event(DAY_RULES_CHANGED))
  announceDayChanged()
}
