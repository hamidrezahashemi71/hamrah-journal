import { effectiveRiskBp } from '../../../../shared/schemas/risk-frame.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { Direction, RiskDraft } from './types.ts'

/**
 * **The percent a new position's draft starts at** — pure; moved here with `initialDraft` from `recompute.ts` (at 249) when
 * the symbol's frame gave the default a second source (RISK-FRAME-1, D-1207; the plan's §2.2, Q1 = A).
 *
 * - A symbol he framed (0094): its own per-trade figure, never above the account's limit — and the form says so under the
 *   box, «پیش‌فرض نماد» (law P2: every prefilled figure says where it came from).
 * - No frame: §11's 1.00 %, never above the account's limit either, and no label — as it always read.
 *
 * **A draft follows its default only while it still reads it**: in PERCENT mode, at the percent it started at. A symbol
 * picked after the form opened, another symbol after `reset`, an account's limit that arrived late — each moves an
 * untouched draft to the new default. A percent he typed, a size he typed, a saved plan's own percent, a trade's percent
 * worked out from its volume: none of them ever moves.
 */

/** §11's default risk: 1.00%. The whole point of the feature is that this is the default path. */
export const DEFAULT_RISK_PCT_BP = 100

/** A new draft's percent, and whether the symbol's frame gave it (the label's question). */
export interface RiskDefault {
  readonly bp: number
  readonly fromSymbol: boolean
}

/** The default on this instrument for this account: the symbol's figure, else 1.00 % — each under the account's limit. */
export function riskDefaultOf(symbolBp: number | null, accountBp: number | null): RiskDefault {
  if (symbolBp !== null) return { bp: effectiveRiskBp(symbolBp, accountBp) ?? symbolBp, fromSymbol: true }
  return { bp: effectiveRiskBp(DEFAULT_RISK_PCT_BP, accountBp) ?? DEFAULT_RISK_PCT_BP, fromSymbol: false }
}

/**
 * **No stop and no target are ever offered from the entry** (PLAN-3, owner's ruling 2026-10-30, D-835 — replacing §11's
 * seed, D-082). §11 seeded a stop one whole price unit from the entry and a target at 2R: a constant in price units
 * (RESEARCH_RULES R3) and a target that is arithmetic on the stop — the 2026-09-17 lesson «تارگت از ساختار، نه از
 * حساب». Typed by hand, the stop and the target stay empty until he types them; a plan «ساخت #plan» builds arrives with
 * both derived from the bar pack, each labelled with where it came from (`shared/plan-build/derive.ts`).
 */
export function initialDraft(direction: Direction = 'LONG', riskPctBp: number = DEFAULT_RISK_PCT_BP): RiskDraft {
  return {
    direction,
    entryScaled: null,
    stopScaled: null,
    targetScaled: null,
    volumeLotsHundredths: null,
    riskPctBp,
    riskInputMode: 'PERCENT',
  }
}

/** Whether a form opening on this card starts at the default: a new one — never a saved card, nor a seed with its own size or percent. */
export function opensAtDefault(card: Partial<Pick<Card, 'id' | 'risk_pct_bp' | 'volume_lots_hundredths'>> | undefined): boolean {
  return card === undefined || ((card.id ?? null) === null && (card.risk_pct_bp ?? null) === null && (card.volume_lots_hundredths ?? null) === null)
}

/** Whether a draft that started at `startedAt` still reads it; null — it never started at one. */
export function readsDefault(draft: RiskDraft, startedAt: number | null): boolean {
  return startedAt !== null && draft.riskInputMode === 'PERCENT' && draft.riskPctBp === startedAt
}

/** One render's answer to a default that may have moved: what the draft now started at, and the percent to move it to. */
export interface Followed {
  readonly startedAt: number | null
  /** Null: the draft stays as it is. */
  readonly riskPctBp: number | null
}

/**
 * **The default moved** (`next`): an untouched draft moves with it and keeps following; one he touched stops following for
 * good. Nothing moves while the default is the one it started at.
 */
export function followDefault(draft: RiskDraft, startedAt: number | null, next: number): Followed {
  if (startedAt === null || startedAt === next) return { startedAt, riskPctBp: null }
  return readsDefault(draft, startedAt) ? { startedAt: next, riskPctBp: next } : { startedAt: null, riskPctBp: null }
}
