import type { StalePlanMode } from './schemas/exec-settings.ts'
import type { SweepChoice } from './schemas/plan-sweep.ts'

/**
 * **A #plan is day-scoped** (PLAN-SWEEP, owner 2026-10-22 14:23). Pure (rule 8): which open plans the day's first open
 * must decide, and whether a choice is one the sweep may make.
 *
 * Stale = still open, written on a day before today (a plan's `day` is the journal tab it sits under — the broker day
 * for an account with a login, D-541), not kept for today, and holding no MetaTrader ticket: an order the broker holds
 * is closed by the broker's own order state through the sync (D-359), never by a press — so withdrawing it is refused
 * (`withdrawalRefusal`) and it is not listed. An alternative whose sibling was taken is decided, not open (D-705).
 */
export interface SweepCandidate {
  readonly id: string
  readonly day: string
  readonly mt5_ticket: string | null
  readonly not_taken: boolean
}

export function isStale(plan: SweepCandidate, today: string, kept: ReadonlySet<string>): boolean {
  return plan.day < today && plan.mt5_ticket === null && !plan.not_taken && !kept.has(plan.id)
}

/** The choice an AUTO mode makes, or null for ASK — the dialog's. */
export function autoChoiceOf(mode: StalePlanMode): Extract<SweepChoice, 'WITHDRAWN' | 'MISSED'> | null {
  if (mode === 'AUTO_WITHDRAW') return 'WITHDRAWN'
  if (mode === 'AUTO_MISSED') return 'MISSED'
  return null
}

/**
 * Whether the dialog's answer decides exactly the plans it was shown — every listed plan once, none other. A plan left
 * out is a refusal, never "unchanged" (the brief: no dismissing without a choice per plan).
 */
export function sweepAnswerRefusal(listed: readonly string[], answered: readonly string[]): string | null {
  if (new Set(answered).size !== answered.length) return 'a plan was answered twice'
  const shown = new Set(listed)
  if (answered.some((id) => !shown.has(id))) return 'a plan that is not one of yesterday’s open plans was answered'
  if (answered.length !== listed.length) return 'every plan listed needs a choice'
  return null
}
