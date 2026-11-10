import { hc } from 'hono/client'

import type { RoutineAppType } from '../../../server/http/routine-routes.ts'
import type { Challenge } from '../../../shared/routine/challenge.ts'
import type { DayRoutineView, FinishInput, RoutineWriteAnswer } from '../../../shared/schemas/day-routine.ts'
import type { GuardSettings, IdentitySettings } from '../../../shared/schemas/guard-settings.ts'
import type { LiveAppType } from '../../../server/http/live-routes.ts'
import type { StatsAppType } from '../../../server/http/stats-routes.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **«آیین پیش‌بازار», his identity and the challenge — the client's calls** (SMB7-C). The day's row is read with the day
 * view (a GET, re-read on every write the bus announces); each write is sent only by his press — never on load, so the
 * day page still sends nothing but GETs — and announced, so the row, the day's cards and the top row read again.
 */
const routine = hc<RoutineAppType>('/api/routine')
const live = hc<LiveAppType>('/api/live')
const stats = hc<StatsAppType>('/api/stats')

export async function readRoutine(accountId: string, day: string, signal: AbortSignal): Promise<DayRoutineView> {
  return unwrap<DayRoutineView>(await routine.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}

/** His No-Trade line as a #note on the day — written once; a second press answers the same row. */
export async function writeNoTradeLine(accountId: string, day: string, body: string): Promise<RoutineWriteAnswer> {
  return announced(unwrap<RoutineWriteAnswer>(await routine.accounts[':id'].days[':day']['no-trade'].$post({ param: { id: accountId, day }, json: { body } })))
}

/** The flow's last step — once; a finished day answers its row as it was. */
export async function finishRoutine(accountId: string, day: string, input: FinishInput): Promise<RoutineWriteAnswer> {
  return announced(unwrap<RoutineWriteAnswer>(await routine.accounts[':id'].days[':day'].finish.$post({ param: { id: accountId, day }, json: input })))
}

/** «هویت و چالش»'s save — announced, so the routine's first screen and «آمار» read the sentence again. */
export async function saveIdentity(accountId: string, identity: IdentitySettings): Promise<GuardSettings> {
  return announced(unwrap<GuardSettings>(await live.accounts[':id'].identity.$put({ param: { id: accountId }, json: identity })))
}

export async function readChallenge(accountId: string, signal: AbortSignal): Promise<Challenge> {
  return unwrap<Challenge>(await stats.accounts[':id'].challenge.$get({ param: { id: accountId } }, { init: { signal } }))
}
