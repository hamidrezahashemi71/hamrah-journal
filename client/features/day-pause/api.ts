import { hc } from 'hono/client'

import type { DayMoodsView } from '../../../shared/schemas/day-mood.ts'
import type { DayPause, DayPauseChoice } from '../../../shared/schemas/day-pause.ts'
import type { DayMoodAppType } from '../../../server/http/day-mood-routes.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'
import { DAY_RULES_CHANGED } from '../day-rules/index.ts'

/**
 * «مکث» set and ended (PAUSE-1, D-1119, D-1122) — on the day rules' own sub-app, a journal write that reaches nothing of
 * MetaTrader. After either, every view reads today's rules again (`DAY_RULES_CHANGED`) — the strip's row, the doors a pause
 * shuts — and the day is announced, so a plan form's rows and a send dialog read S6 again.
 *
 * A refusal is an answer, not a failure: `{ refused }` (409) comes back as data for the popover to say inline.
 */
const days = hc<DayMoodAppType>('/api/day-mood')

export type PauseAnswer = { readonly pause: DayPause } | { readonly refused: string }

async function refusalOf(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null)
  if (typeof body === 'object' && body !== null && 'refused' in body && typeof body.refused === 'string') return body.refused
  throw new Error(`HTTP ${String(response.status)}`)
}

export async function startPause(accountId: string, choice: DayPauseChoice): Promise<PauseAnswer> {
  const response = await days.accounts[':id']['day-pause'].$put({ param: { id: accountId }, json: choice })
  // Read again either way: a pause set, or — refused — another tab's pause, or a day ended meanwhile, shown as it is.
  window.dispatchEvent(new Event(DAY_RULES_CHANGED))
  announceDayChanged()
  if (response.status === 201) return { pause: await response.json() }
  return { refused: await refusalOf(response) }
}

/** The pauses that meet his day (the day-mood view's, D-1125) — what «در مکث باز شد» reads. */
export async function readDayPauses(accountId: string, day: string, signal: AbortSignal): Promise<readonly DayPause[]> {
  return (await unwrap<DayMoodsView>(await days.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))).pauses
}

export async function resumePause(accountId: string): Promise<{ readonly refused: string } | null> {
  const response = await days.accounts[':id']['day-pause'].$delete({ param: { id: accountId } })
  // Read again either way: NOT_PAUSED is its time passed, or another tab ended it — the row shows what is.
  window.dispatchEvent(new Event(DAY_RULES_CHANGED))
  announceDayChanged()
  return response.status === 204 ? null : { refused: await refusalOf(response) }
}
