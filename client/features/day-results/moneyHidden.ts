import type { DayResults } from '../../../shared/schemas/day-results.ts'
import { useBalanceVeil } from '../day-rules/index.ts'
import { dayResultsView, type DayResultsView } from './view.ts'

/**
 * **Whether «کارنامهٔ روز» draws its money** (D-1158) — the box's and the rail's one reading of G8's veil: the BALANCE
 * itself (`veiled()` with no day), because a past day's end balance is within a day of today's and its start → end works
 * the balance out. So it is hidden on every day while today's balance is, unless he lifted it with the header's eye — and
 * it FAILS CLOSED (D-1142): the rules of THIS account on their way, failed, or another account's read hide it (D-1144).
 * Not `veiled(day)`: that is a card's figure of `day`, and on a past day it shows. «آمار»'s own eye (D-1156) is «آمار»'s
 * page; this page is by-rule, so its choice does not reach here.
 */
export function useMoneyHidden(accountId: string): boolean {
  return useBalanceVeil(accountId).veiled()
}

/**
 * The box's view of C1's answer under that veil — the one place the two meet, so the box cannot place its lines unveiled
 * (data-integrity-reviewer's MINOR 2 on C2: the wiring is pinned by `money-hidden.test.ts`, not left to the box).
 */
export function useResultsView(accountId: string, results: DayResults | null): { veiled: boolean; view: DayResultsView | null } {
  const veiled = useMoneyHidden(accountId)
  return { veiled, view: results === null ? null : dayResultsView(results, { veiled }) }
}
