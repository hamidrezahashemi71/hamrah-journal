import { createContext, use } from 'react'

import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'

/**
 * **The day's plan closures, for a plan's own card** (UX-8 A6, D-980) — the day read's `closures`, the same rows the
 * list draws a closed plan's line from, so a card can say at a glance that he let it go. Empty until the day is read.
 */
export const PlanClosuresContext = createContext<readonly PlanClosure[]>([])
export const usePlanClosures = (): readonly PlanClosure[] => use(PlanClosuresContext)
