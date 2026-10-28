import { riskBudgetMinor } from '../risk.ts'
import type { SurviveState } from '../schemas/survive.ts'
import type { DayBudget, UnknownReason } from '../live-guard/budget.ts'
import type { Ceiling, PropDrawdown } from '../live-guard/prop-drawdown.ts'
import { L2_PCT as CEILING_L2_PCT } from '../live-guard/prop-drawdown.ts'
import { DAILY_LOSS_L2_PCT } from '../live-guard/r1-daily-loss.ts'

/**
 * **«فردا معامله می‌کنم؟» — one answer from the figures the guard already holds** (SURVIVE-1, owner's brief of
 * 2026-10-27 from Michael Toma; D-778). Pure, integer minor units; no limit of its own, no figure of its own.
 *
 * The worst case is every open position stopped out at its current stop, now. Each limit is judged by **its own rule's
 * figure**, so the answer can never disagree with the rule that would fire:
 *
 *   own daily (R1)    realized loss + open risk to the stops (the budget's WC, `budget.ts`)  of daily_loss_max_bp × sod
 *   prop daily (R30)  limit − room, the room being what a full stop-out leaves (`ceilingRoomMinor`)
 *   prop total (R31)  the same, of the total ceiling
 *
 * `at_risk` is the worst case past level 2 of any limit — each rule's own level 2 (R1 75 %, R30/R31 60 %); `no` is
 * one at or past 100 %. A breach is certain whatever else is unknown, so `no` wins; then `unknown` (a position with no
 * stop or no price: no worst case is guessed); then the highest `at_risk`. `extra_risk_minor` is a leg not yet open —
 * the sizing panel's — added to every limit's worst case.
 */
export type SurviveLimit = 'own-daily' | 'prop-daily' | 'prop-total'

export interface LimitWorst {
  readonly limit: SurviveLimit
  readonly limit_minor: number
  /** The worst case against this limit; null when it cannot be known. */
  readonly worst_minor: number | null
  /**
   * What is certain whatever the unknown stop does — the day's realized loss, for his own limit. A breach this alone
   * reaches is a breach (`no`), never «نامشخص». 0 for a ceiling: its figure starts from the equity, not a lower bound.
   */
  readonly floor_minor: number
  /** This limit's own rule's level 2, in percent. */
  readonly l2_pct: number
}

/** `room`: a ceiling's room was not measured while the open risk was — inconsistent inputs, never read as «بله». */
export type UnknownWhy = UnknownReason | 'basis' | 'room'

/** What the guard holds for the answer: one row per limit set, and why a worst case is unknown when one is. */
export interface SurviveFacts {
  readonly limits: readonly LimitWorst[]
  readonly unknown: UnknownWhy | null
  /** The prop leaves no second chance and its total ceiling already stands at level 2 (`prop_chance_again` = 0). */
  readonly last_chance: boolean
}

export type Tomorrow =
  | { readonly state: 'yes' }
  | { readonly state: 'at_risk'; readonly limit: SurviveLimit; readonly pct_tenths: number }
  | { readonly state: 'no'; readonly limit: SurviveLimit }
  | { readonly state: 'unknown'; readonly why: UnknownWhy }

/** The worst case under a ceiling: what it would use with every stop hit. Null while the room is unknown. */
function ceilingWorst(ceiling: Ceiling | null): number | null {
  return ceiling === null || ceiling.room_minor === null ? null : ceiling.limit_minor - ceiling.room_minor
}

/**
 * The rows the answer is judged on — none for a limit that is off. Null when the day's budget was not measured
 * (today's deals or the history unread): then there is nothing to say, and nothing is said.
 */
export function surviveFacts(input: {
  readonly budget: DayBudget | null
  readonly propDrawdown: PropDrawdown | null
  readonly dailyLossBp: number | null
  readonly chanceAgain: 0 | 1
}): SurviveFacts | null {
  const { budget, propDrawdown } = input
  if (budget === null) return null
  const limits: LimitWorst[] = []
  let unknown: UnknownWhy | null = budget.used.state === 'unknown' ? budget.used.reason : null

  if (input.dailyLossBp !== null) {
    const limit_minor = riskBudgetMinor(input.dailyLossBp, budget.balance_at_day_start_minor)
    if (limit_minor > 0) {
      limits.push({
        limit: 'own-daily', limit_minor, worst_minor: budget.used.state === 'known' ? budget.used.used_minor : null,
        floor_minor: budget.realized_loss_minor, l2_pct: DAILY_LOSS_L2_PCT,
      })
    }
  }
  const daily = propDrawdown?.daily ?? null
  if (daily !== null) {
    if (daily.ceiling === null) unknown ??= 'basis'
    else limits.push({ limit: 'prop-daily', limit_minor: daily.ceiling.limit_minor, worst_minor: ceilingWorst(daily.ceiling), floor_minor: 0, l2_pct: CEILING_L2_PCT })
  }
  const total = propDrawdown?.total ?? null
  if (total !== null) limits.push({ limit: 'prop-total', limit_minor: total.limit_minor, worst_minor: ceilingWorst(total), floor_minor: 0, l2_pct: CEILING_L2_PCT })

  // A limit that is set but has no worst case is unknown, never skipped (`data-integrity-reviewer`, SURVIVE-1).
  if (limits.some((row) => row.worst_minor === null)) unknown ??= 'room'
  const last_chance = input.chanceAgain === 0 && total !== null && total.used_minor * 100 >= total.limit_minor * CEILING_L2_PCT
  return { limits, unknown, last_chance }
}

/** The answer, with `extraRiskMinor` — a leg being sized — in every worst case. Null when no limit is set at all. */
export function tomorrowAnswer(facts: SurviveFacts, extraRiskMinor = 0): Tomorrow | null {
  if (facts.limits.length === 0 && facts.unknown === null) return null
  const judged = facts.limits.flatMap((row) => (row.worst_minor === null || row.limit_minor <= 0 ? [] : [{ ...row, worst: row.worst_minor + extraRiskMinor }]))
  const certain = facts.limits.map((row) => ({ ...row, worst: (row.worst_minor ?? row.floor_minor) + extraRiskMinor }))

  const breached = certain.find((row) => row.limit_minor > 0 && row.worst >= row.limit_minor)
  if (breached !== undefined) return { state: 'no', limit: breached.limit }
  if (facts.unknown !== null) return { state: 'unknown', why: facts.unknown }

  const atRisk = judged
    .filter((row) => row.worst * 100 >= row.limit_minor * row.l2_pct)
    .map((row) => ({ limit: row.limit, pct_tenths: Math.floor((row.worst * 1000) / row.limit_minor) }))
    .sort((a, b) => b.pct_tenths - a.pct_tenths)[0]
  return atRisk === undefined ? { state: 'yes' } : { state: 'at_risk', ...atRisk }
}

/**
 * The state a leg is frozen with (0046, D-779) — the answer of the tick that first saw it, the leg already in the worst
 * case. `unknown` is a real answer; null only when there is none to give (no limit set, or the day unmeasured).
 */
export const frozenState = (facts: SurviveFacts | null): SurviveState | null => (facts === null ? null : tomorrowAnswer(facts)?.state ?? null)
