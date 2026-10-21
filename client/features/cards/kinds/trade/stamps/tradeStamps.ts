import { createContext, useContext } from 'react'

import type { TradeStamps } from '../../../../../../shared/trade-stamps/stamps.ts'

/**
 * **Each of the day's trades' entry stamps** (GREEN-1, D-653) — the day read's `trade_stamps`, keyed by card id. A
 * context, as the level moves are: `DayRead` provides it, and with no provider (or an older server) a card shows none.
 */
export type TradeStampsByCard = Readonly<Record<string, TradeStamps>>

export const NO_STAMPS: TradeStampsByCard = {}

export const TradeStampsContext = createContext<TradeStampsByCard>(NO_STAMPS)

export function useTradeStamps(cardId: string): TradeStamps | null {
  return useContext(TradeStampsContext)[cardId] ?? null
}
