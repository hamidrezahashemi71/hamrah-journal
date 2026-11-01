import { createContext, useContext } from 'react'

import type { BreakoutSnapshot } from '../../../shared/schemas/breakout.ts'

/**
 * **The day's breakout snapshots, by card** (BRK-1, D-873) — the day read's `breakouts`, keyed here. A context, as the
 * trade stamps are: `DayRead` provides it, and with no provider (or an older server) a card shows no line.
 */
export type BreakoutsByCard = ReadonlyMap<string, BreakoutSnapshot>

export const NO_BREAKOUTS: BreakoutsByCard = new Map()

export const BreakoutsContext = createContext<BreakoutsByCard>(NO_BREAKOUTS)

export function byCard(snapshots: readonly BreakoutSnapshot[] | undefined): BreakoutsByCard {
  return snapshots === undefined ? NO_BREAKOUTS : new Map(snapshots.map((snapshot) => [snapshot.card_id, snapshot]))
}

export function useBreakout(cardId: string): BreakoutSnapshot | null {
  return useContext(BreakoutsContext).get(cardId) ?? null
}
