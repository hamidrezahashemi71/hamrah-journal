import { useSyncExternalStore } from 'react'

/**
 * **Which account is the mechanical player's twin, as the switch last said** (SIM-4) — so the day draws its cards as the
 * player's: «مکانیکی», no edit, no delete (P5: never presented as his). Held here rather than in a provider because the
 * switch sits in the transport bar, above every page, and the cards in the day below it. Null outside the simulator and
 * before his first switch-on. The server refuses his writes to those cards whatever this says.
 */
let twinId: string | null = null
const listeners = new Set<() => void>()

export function setTwinId(id: string | null): void {
  if (id === twinId) return
  twinId = id
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export type CardListVariant = 'own' | 'mechanical'

/** How the day's cards of `accountId` are drawn: the player's when it is the twin the switch last named, else his. */
export const variantOf = (twin: string | null, accountId: string): CardListVariant => (twin === accountId ? 'mechanical' : 'own')

export function useCardVariant(accountId: string): CardListVariant {
  return variantOf(useSyncExternalStore(subscribe, () => twinId, () => twinId), accountId)
}
