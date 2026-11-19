import { createContext, useContext } from 'react'

import type { AfterResultFact } from '../../../shared/schemas/after-result.ts'

/**
 * **Each closing result of the day on screen, and his answers at it** (HOUG-1, D-1024) — the day read's `after_result`,
 * keyed by the result's id. A context, as the entry stamps are: `DayRead` provides it; with no provider (or an older
 * server) no result has any, and the row under it is the day-mood's as before.
 */
export type AfterResultsByCard = Readonly<Record<string, AfterResultFact>>

export const NO_AFTER_RESULTS: AfterResultsByCard = {}

export const AfterResultsContext = createContext<AfterResultsByCard>(NO_AFTER_RESULTS)

export function afterResultsByCard(rows: readonly AfterResultFact[] | undefined): AfterResultsByCard {
  return rows === undefined ? NO_AFTER_RESULTS : Object.fromEntries(rows.map((row) => [row.result_card_id, row]))
}

export function useAfterResult(resultCardId: string): AfterResultFact | null {
  return useContext(AfterResultsContext)[resultCardId] ?? null
}

/**
 * **What the host knows, for the line under a result and the strip row** — today's pending results, and the press that
 * opens the dialog over some of them. With no host (a static render) nothing is pending and a press does nothing.
 */
export interface AfterResultHostValue {
  readonly pending: readonly AfterResultFact[]
  readonly openOver: (resultIds: readonly string[]) => void
}

export const AfterResultHostContext = createContext<AfterResultHostValue>({ pending: [], openOver: () => undefined })

export const useAfterResultHost = (): AfterResultHostValue => useContext(AfterResultHostContext)
