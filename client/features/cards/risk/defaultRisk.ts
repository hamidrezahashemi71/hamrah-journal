import { effectiveRiskBp } from '../../../../shared/schemas/risk-frame.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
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
 * worked out from its volume: none of them ever moves — nor one he typed that happens to equal the default (`useRiskDraft`).
 */

/** §11's default risk: 1.00%. The whole point of the feature is that this is the default path. */
export const DEFAULT_RISK_PCT_BP = 100

/** A new draft's percent, and whether the symbol's frame gave it (the label's question). */
export interface RiskDefault {
  /** Null: no new plan on this symbol now, so none is proposed (SIZE-CEIL-1). */
  readonly bp: number | null
  readonly fromSymbol: boolean
  /** The symbol a new plan's default was read for; absent from a form the ceiling does not size (the trade, the calculator). */
  readonly symbol?: string
  /** The ceiling gave it: the money the lots are floored from, null under «پلن تازه نه». Absent: the frame's figure, or 1.00 %. */
  readonly ceiling?: { readonly budgetMinor: number | null }
}

/** The default on this instrument for this account: the symbol's figure, else 1.00 % — each under the account's limit. */
export function riskDefaultOf(symbolBp: number | null, accountBp: number | null): RiskDefault & { readonly bp: number } {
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
export function initialDraft(direction: Direction = 'LONG', riskPctBp: number | null = DEFAULT_RISK_PCT_BP): RiskDraft {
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

const BASIS_POINTS = 10_000

/** What the form is told of a new plan's ceiling: the size to propose, or that there is none. It reads no more of the guard than this. */
export interface ProposedCeiling {
  readonly state: 'SIZED' | 'NO_PLAN' | 'UNKNOWN'
  readonly money_minor: number | null
}

/**
 * **What a new plan starts at: the ceiling** (SIZE-CEIL-1, D-1255; his R5). `today` is the default there would be without it.
 *
 * The ceiling is money, reckoned on the balance at broker-day start; the card stores a percent of `balance_at_plan_minor`, the
 * balance now. So the percent is that money over THIS balance, floored — one stored percent, one denominator, never above the
 * ceiling — and the lots are floored from the money itself. The mode stays PERCENT: the app proposed it, he typed nothing.
 *
 * No new plan: no percent and no lots. Not known: `today`'s default. The line under the lots says which (`CeilingLine`).
 */
export function planRiskDefault(today: RiskDefault, ceiling: ProposedCeiling | null, symbol: string | null, balanceMinor: number | null): RiskDefault {
  if (symbol === null) return today
  if (ceiling?.state === 'NO_PLAN') return { bp: null, fromSymbol: false, symbol, ceiling: { budgetMinor: null } }
  if (ceiling?.state !== 'SIZED' || ceiling.money_minor === null || balanceMinor === null || balanceMinor <= 0) return { ...today, symbol }
  const bp = Math.min(Math.floor((ceiling.money_minor * BASIS_POINTS) / balanceMinor), BASIS_POINTS)
  // Under one basis point there is no percent to record: none, never a stored 0 % nobody chose.
  if (bp < 1) return { bp: null, fromSymbol: false, symbol, ceiling: { budgetMinor: null } }
  return { bp, fromSymbol: false, symbol, ceiling: { budgetMinor: ceiling.money_minor } }
}

/**
 * **What a new position starts at, as its form reads it** — the frame's or 1.00 %, and on a new #plan the ceiling's in its place.
 * The form's own composition, and a pasted block's, whose lots are compared with this size before the form opens (SCAN-2, D-1267).
 */
export function newRiskDefault(instrument: Pick<Instrument, 'symbol' | 'risk_per_trade_bp'> | null, accountBp: number | null, ceilingOf: ((symbol: string) => ProposedCeiling | null) | undefined, balanceMinor: number | null): RiskDefault {
  const today = riskDefaultOf(instrument?.risk_per_trade_bp ?? null, accountBp)
  return ceilingOf === undefined || instrument === null ? today : planRiskDefault(today, ceilingOf(instrument.symbol), instrument.symbol, balanceMinor)
}

/** Whether a form opening on this card starts at the default: a new one — never a saved card, nor a seed with its own size or percent. */
export function opensAtDefault(card: Partial<Pick<Card, 'id' | 'risk_pct_bp' | 'volume_lots_hundredths'>> | undefined): boolean {
  return card === undefined || ((card.id ?? null) === null && (card.risk_pct_bp ?? null) === null && (card.volume_lots_hundredths ?? null) === null)
}

/** Whether a draft that started at `startedAt` still reads it; null — it never started at one. */
export function readsDefault(draft: RiskDraft, startedAt: RiskDefault | null): startedAt is RiskDefault {
  return startedAt !== null && draft.riskInputMode === 'PERCENT' && draft.riskPctBp === startedAt.bp
}

/**
 * **He types lots over a new plan's proposed ones** (D-1255): the proposal's percent goes with them. Typed after the prices, the
 * lots say their own percent (§11); typed before, there is none yet — and the proposal's would re-size his lots at the next price.
 */
export function sizedByHim(draft: RiskDraft, startedAt: RiskDefault | null): RiskDraft {
  return readsDefault(draft, startedAt) && startedAt.symbol !== undefined ? { ...draft, riskPctBp: null } : draft
}

/** One render's answer to a default that may have moved: what the draft now started at, and whether it moves there. */
export interface Followed {
  readonly startedAt: RiskDefault | null
  readonly moves: boolean
}

const sameDefault = (a: RiskDefault, b: RiskDefault): boolean =>
  a.bp === b.bp && a.fromSymbol === b.fromSymbol && a.symbol === b.symbol && (a.ceiling === undefined) === (b.ceiling === undefined) && a.ceiling?.budgetMinor === b.ceiling?.budgetMinor

/**
 * **The default moved** (`next`): an untouched draft moves with it and keeps following; one he touched stops following for
 * good. Nothing moves while the default is the one it started at — nor when the ceiling it stands at can no longer be read for
 * that symbol: one failed read must not lift the lots to 1.00 %. The line says it is not known.
 */
export function followDefault(draft: RiskDraft, startedAt: RiskDefault | null, next: RiskDefault): Followed {
  if (startedAt === null || sameDefault(startedAt, next)) return { startedAt, moves: false }
  if (startedAt.ceiling !== undefined && next.ceiling === undefined && startedAt.symbol === next.symbol) return { startedAt, moves: false }
  return readsDefault(draft, startedAt) ? { startedAt: next, moves: true } : { startedAt: null, moves: false }
}
