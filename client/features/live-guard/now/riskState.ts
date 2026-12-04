import type { BudgetStatus } from '../../../../shared/live-guard/status.ts'

/**
 * **The guard's three states of a measure** (GUARD-BOX-1 §1.6, D-1140) — calm, near its limit, at its limit; no green
 * (D-031). One pair of fractions for every measure, in one place: **near from ½, the edge from ⅘ of the measure's own
 * limit** — the edge is the very moment R30/R31's level-3 alert speaks (`L3_PCT`, a test ties the two). A stricter firm has
 * smaller limits, never other fractions. Integer cross-multiplication only: no float, no rounding of its own.
 *
 * Display only: nothing here judges, sends or moves — the guard's rules decide, this only says where a figure stands.
 * No hysteresis (R30's level holds until five points under): coming down, a measure turns calm at once.
 */
export type RiskState = 'calm' | 'near' | 'edge'

export interface Fraction {
  readonly num: number
  readonly den: number
}

export const NEAR: Fraction = { num: 1, den: 2 }
export const EDGE: Fraction = { num: 4, den: 5 }

const atLeast = (used: number, limit: number, share: Fraction): boolean => used * share.den >= limit * share.num

/** Where `used` stands against `limit` — null for a limit that is not a positive amount (there is no share of nothing). */
export function riskStateOf(used: number, limit: number): RiskState | null {
  if (limit <= 0) return null
  if (atLeast(used, limit, EDGE)) return 'edge'
  if (atLeast(used, limit, NEAR)) return 'near'
  return 'calm'
}

/**
 * **The risk left as a whole percent of today's budget** — the folded rail's figure and the faint line's (ruled
 * 2026-11-23 15:33; Q3 = A): `100 − ⌈used × 100 / budget⌉`, rounded against him, so 1 used of 300 leaves 99. Over the
 * budget it is negative and keeps its sign. Null with no budget set, a budget that is not a positive amount (a 1-bp
 * budget halved, a day start at or under zero — data-integrity-reviewer A4), or a risk used that cannot be told.
 * A share of the budget tells nothing of the balance: the same figure with the balance hidden.
 */
export function leftShareOfBudget(budget: BudgetStatus): number | null {
  if (budget.budget_minor === null || budget.budget_minor <= 0 || budget.used.state !== 'known') return null
  return 100 - Math.ceil((budget.used.used_minor * 100) / budget.budget_minor)
}

/** The state of a printed share of the budget — taken from the very figure he reads (A5), never from the minor units. */
export const shareState = (leftShare: number): RiskState => riskStateOf(100 - leftShare, 100) ?? 'edge'
