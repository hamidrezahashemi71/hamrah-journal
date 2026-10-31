import { hc } from 'hono/client'

import type { DayMoodInput, DayMoodsView } from '../../../shared/schemas/day-mood.ts'
import type { DayMoodAppType } from '../../../server/http/day-mood-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * «حال و هوا» (FIELD-1F, D-612) — on its own sub-app, beside the day's context. A journal read and a journal write:
 * nothing here reaches MetaTrader.
 */
const moods = hc<DayMoodAppType>('/api/day-mood')

/** Said on the window after every mood he sets, so the chip and the header's history read it again. */
export const MOOD_CHANGED = 'hamrah:day-mood'

export async function readDayMoods(accountId: string, day: string, signal: AbortSignal): Promise<DayMoodsView> {
  return unwrap<DayMoodsView>(await moods.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}

export async function setDayMood(accountId: string, day: string, input: DayMoodInput): Promise<DayMoodsView> {
  const view = await unwrap<DayMoodsView>(await moods.accounts[':id'].days[':day'].$post({ param: { id: accountId, day }, json: input }))
  window.dispatchEvent(new Event(MOOD_CHANGED))
  announceDayChanged()
  return view
}
