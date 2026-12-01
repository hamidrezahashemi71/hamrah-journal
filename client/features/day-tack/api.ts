import type { TackPlace } from '../../../shared/schemas/day-tack.ts'
import { DayTackRefusalSchema, type HeldCard } from '../../../shared/schemas/day-tack-refusal.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/** The day's two places are two other cards' — named, for the toast to say in his words. */
export class DayFull extends Error {
  override name = 'DayFull'
  readonly held: readonly HeldCard[]
  constructor(held: readonly HeldCard[]) {
    super('two cards of this day are tacked already')
    this.held = held
  }
}

/**
 * **His press** (DAY-PIN-1, D-1117) — `PUT /api/cards/:id/day-tack`, announced so the day re-reads (§4 «Refetch after a
 * write»): the place the card took, or null once let go. A refused third is announced too, before it is thrown — the two it
 * names may have been tacked in another window, and this page then shows them.
 */
export async function setDayTack(cardId: string, tacked: boolean): Promise<TackPlace | null> {
  const response: Response = await api.api.cards[':id']['day-tack'].$put({ param: { id: cardId }, json: { tacked } })
  const held = await heldIn(response)
  if (held !== null) {
    announceDayChanged()
    throw new DayFull(held)
  }
  return (await announced(unwrap<{ day_tack: TackPlace | null }>(response))).day_tack
}

/** The two a 409 names — null for every other answer, which is the server's own to say. */
export async function heldIn(response: Response): Promise<readonly HeldCard[] | null> {
  if (response.status !== 409) return null
  const parsed = DayTackRefusalSchema.safeParse(await response.clone().json().catch(() => null))
  return parsed.success ? parsed.data.held : null
}
