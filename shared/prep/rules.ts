import type { DayContextValue } from '../schemas/day-context.ts'
import type { PrepLabel, TradablePrepKind } from '../schemas/prep.ts'
import type { ProposalLabel } from '../schemas/signal.ts'

/**
 * **The prep's three small rules** (PREP-1; the owner's plan-mode rulings of 2026-11-09, D-941, D-942). Pure.
 *
 * - **Whose trend a level's plan follows** (his ruling R2): his CTX-1 call when he has made one — his call is the only
 *   context in force — else SIG-A's 09:30 proposal, else the indicator's own label.
 * - **The side of a level's plan** (R2): a trend day, the trend's side on all four levels (PLAY-1); a range day, PLAY-2's
 *   fade — sell the highs, buy the lows. One button per level, its side said on it.
 * - **The cross-check** (spec §7.2): SIG-A's row of record against the indicator's reading of the same bars. The same
 *   formula on the same bars — a ratio more than 0.01 apart, or another label, is a defect in one of them.
 * - **The day fact «پرپ انجام شد»** (PREP-1 item 5): his press of «تأیید پرپ», a context called, and at least one #plan —
 *   all three, or not done, saying which is missing. Recorded, never a gate (SMB7).
 */

export type PrepTrend = DayContextValue

export interface TrendOf {
  readonly trend: PrepTrend
  readonly from: 'CALL' | 'PROPOSAL' | 'INDICATOR'
}

export function prepTrendOf(call: DayContextValue | null, proposal: ProposalLabel | null, indicator: PrepLabel): TrendOf {
  if (call !== null) return { trend: call, from: 'CALL' }
  if (proposal !== null && proposal !== 'UNKNOWN') return { trend: proposal, from: 'PROPOSAL' }
  return { trend: indicator, from: 'INDICATOR' }
}

export type PrepSide = 'LONG' | 'SHORT'

const HIGHS: ReadonlySet<TradablePrepKind> = new Set(['PDH', 'OR-H'])

export function prepSideOf(kind: TradablePrepKind, trend: PrepTrend): PrepSide {
  if (trend === 'UP') return 'LONG'
  if (trend === 'DOWN') return 'SHORT'
  return HIGHS.has(kind) ? 'SHORT' : 'LONG'
}

/** PLAY-1 on a trend day, PLAY-2 on a range day — whose stop and target rules a prep plan's text names. */
export type PrepPlay = 'PLAY_1' | 'PLAY_2'
export const prepPlayOf = (trend: PrepTrend): PrepPlay => (trend === 'RANGE' ? 'PLAY_2' : 'PLAY_1')

/** More than this many ten-thousandths apart is a defect (spec §3: "a difference > 0.01 in ratio"). */
export const CROSS_CHECK_BP = 100

export type CrossCheck =
  | { readonly state: 'none' }
  | { readonly state: 'agree' }
  | { readonly state: 'differ'; readonly delta_bp: number; readonly labels_differ: boolean }

/** SIG-A's row against the indicator's — `none` while SIG-A has no reading of the day (no row, or «نامعلوم»). */
export function crossCheckOf(record: { readonly label: ProposalLabel; readonly ratio_bp: number | null } | null, indicator: { readonly label: PrepLabel; readonly ratio_bp: number }): CrossCheck {
  if (record === null || record.label === 'UNKNOWN' || record.ratio_bp === null) return { state: 'none' }
  const delta = Math.abs(record.ratio_bp - indicator.ratio_bp)
  const labelsDiffer = record.label !== indicator.label
  return delta > CROSS_CHECK_BP || labelsDiffer ? { state: 'differ', delta_bp: delta, labels_differ: labelsDiffer } : { state: 'agree' }
}

export type PrepMissing = 'CONFIRM' | 'CONTEXT' | 'PLANS'

export type PrepDayFact = { readonly done: true } | { readonly done: false; readonly missing: readonly PrepMissing[] }

export function prepDayFactOf(input: { readonly confirmed: boolean; readonly contextCalled: boolean; readonly plans: number }): PrepDayFact {
  const missing: PrepMissing[] = [
    ...(input.confirmed ? [] : ['CONFIRM' as const]),
    ...(input.contextCalled ? [] : ['CONTEXT' as const]),
    ...(input.plans > 0 ? [] : ['PLANS' as const]),
  ]
  return missing.length === 0 ? { done: true } : { done: false, missing }
}
