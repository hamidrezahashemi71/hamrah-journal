import { PlayerViewSchema, SIM_PLAYER_API, type PlayerView } from '../../../../shared/sim/player/api.ts'
import { announceDayChanged } from '../../../app/dayChanged.ts'
import { useResource, type Resource } from '../../../app/useResource.ts'
import { setTwinId } from './twin.ts'

/**
 * **The mechanical player's switch and its day** (SIM-4) — the simulator's own route; his journal has none (a 404, never
 * asked: this is drawn only on the simulator's page). Read again on every change the day bus announces — the live
 * status's `breakouts_at` moves when the player writes (S4). An account that is neither his SIM account nor its twin
 * answers nothing to show.
 */
async function answerOf(response: Response): Promise<PlayerView | null> {
  if (response.status === 400) return null
  if (!response.ok) throw new Error(`the simulator answered ${String(response.status)}`)
  const view = PlayerViewSchema.parse(await response.json())
  setTwinId(view.twin_id)
  return view
}

export async function readPlayer(accountId: string, day: string, signal: AbortSignal): Promise<PlayerView | null> {
  return answerOf(await fetch(`${SIM_PLAYER_API}?${new URLSearchParams({ account_id: accountId, day }).toString()}`, { signal }))
}

/** A switch the simulator did not make, by its reason: `login-held` (an orphaned twin holds the player's login) or another. */
export class SwitchRefused extends Error {
  readonly reason: string
  constructor(reason: string) {
    super(`the player did not switch: ${reason}`)
    this.reason = reason
  }
}

export async function switchPlayer(accountId: string, day: string, on: boolean): Promise<PlayerView> {
  const response = await fetch(SIM_PLAYER_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account_id: accountId, day, on }) })
  if (!response.ok) {
    const answer = await response.json().catch(() => null) as { refused?: unknown } | null
    throw new SwitchRefused(typeof answer?.refused === 'string' ? answer.refused : String(response.status))
  }
  const view = PlayerViewSchema.parse(await response.json())
  setTwinId(view.twin_id)
  announceDayChanged() // the first switch-on makes an account: the switcher and the day read again (S4)
  return view
}

export function usePlayer(accountId: string, day: string): Resource<PlayerView | null> {
  return useResource((signal) => readPlayer(accountId, day, signal), [accountId, day], { refetch: 'on-day-change' })
}
