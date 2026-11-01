import { createContext, useContext } from 'react'

import type { SignalReconciliation } from '../../../shared/schemas/edge-health.ts'

/**
 * **The day's trades taken from a shadow signal, by card** (SIG-C, D-889) — the day read's `reconciliations`, keyed here.
 * A context, as the breakout snapshots are: `DayRead` provides it, and with no provider (or an older server) a #trade
 * shows no line.
 */
export type ReconciliationsByTrade = ReadonlyMap<string, SignalReconciliation>

export const NO_RECONCILIATIONS: ReconciliationsByTrade = new Map()

export const ReconciliationsContext = createContext<ReconciliationsByTrade>(NO_RECONCILIATIONS)

export function byTrade(rows: readonly SignalReconciliation[] | undefined): ReconciliationsByTrade {
  return rows === undefined ? NO_RECONCILIATIONS : new Map(rows.map((row) => [row.trade_card_id, row]))
}

export function useReconciliation(cardId: string): SignalReconciliation | null {
  return useContext(ReconciliationsContext).get(cardId) ?? null
}
