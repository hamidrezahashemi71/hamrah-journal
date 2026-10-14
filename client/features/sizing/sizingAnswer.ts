import { legRiskMinor, qHundredths, sizeLeg } from '../../../shared/live-guard/pyramid-sizing.ts'
import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { plannedRrHundredths, type InstrumentSpec } from '../../../shared/risk.ts'

/**
 * **What the sizing panel says for one entry he is about to make** (5L-B2; Addendum B §6). Pure: the guard's last
 * status and what he typed in, the answer out. **It writes nothing and decides nothing** — the assistant never trades,
 * so this is the size he needs *before* he enters, and an alert, not this, records what he then did.
 *
 * The risk a leg may take is `pyramid-sizing.ts`'s own (the functions R11 judges by), read from the room the guard
 * last saw; the R:R is the card form's own figure, of a target **he** typed — none is ever proposed from the stop.
 *
 * **Why an entry is not allowed** is every reason that holds, never only the first: the budget used up, an earlier leg
 * not at break-even (B6), the adds already at their maximum (B8), the profit lock (B3) — and the ways the figures can
 * be missing, each said rather than sized across.
 */
export type Blocked =
  | 'no-budget' | 'risk-unknown' | 'budget-exhausted' | 'earlier-leg' | 'max-adds' | 'profit-lock' | 'pyramid-unknown' | 'allowed-unknown'

export interface SizingInput {
  readonly budget: BudgetStatus | null
  readonly sizing: SizingStatus
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  /** The symbol's row of the journal's instruments; null when it has none — nothing is priced without one (D-252). */
  readonly instrument: InstrumentSpec | null
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  readonly targetScaled: number | null
  /** The setup he chose has its own exit plan (SP2L, `shared/setups`): a first leg under the minimum R:R is then information only. */
  readonly fixedExitPlan: boolean
  /** The chosen setup version's own least R:R (CTX-1): it stands in for the account's; null — the account's is the minimum. */
  readonly setupRrMinHundredths: number | null
  /**
   * w_ctx × w_news (CTX-1, D-560) — never w_dd: `per_trade_minor` is already halved by rule 15c. Null while the
   * weight's inputs are not read: nothing is sized, rather than an unweighted size.
   */
  readonly weightBp: number | null
}

export type Size =
  /** Entry or stop not typed yet, or nothing to size from. */
  | { readonly state: 'waiting' }
  | { readonly state: 'stop-side' }
  /** Below the minimum volume: the entry is not possible at this stop distance. */
  | { readonly state: 'too-small' }
  /** `cost_known` false: no opening deal on the symbol to read a commission from, so the lots hold the distance alone. */
  | { readonly state: 'sized'; readonly volume_lots_hundredths: number; readonly risk_minor: number; readonly cost_known: boolean }

export interface SizingAnswer {
  /** 1 for a new pyramid, n + 1 beside one with n legs; null when the deals do not say. */
  readonly leg: number | null
  readonly room_minor: number | null
  readonly allowed_minor: number | null
  /** q in hundredths: the pyramid's own once it has a first leg, otherwise the one this first leg would fix. */
  readonly q_hundredths: number | null
  readonly blocked: readonly Blocked[]
  readonly size: Size
  readonly rr_hundredths: number | null
  /** `below`: a first leg under the minimum. `below-fixed-plan`: the same, said as information. */
  readonly rr: 'ok' | 'below' | 'below-fixed-plan' | null
  /** The minimum it is compared with, and whose: the setup version's own, else the account's (owner's ruling). */
  readonly rr_min: { readonly hundredths: number; readonly source: 'setup' | 'account' } | null
}

export function sizingAnswer(input: SizingInput): SizingAnswer {
  const { budget, sizing, direction } = input
  const pyramid = sizing.pyramids.find((one) => one.symbol === input.symbol && one.direction === direction) ?? null
  const leg = pyramid === null ? 1 : pyramid.legs === null ? null : pyramid.legs + 1
  const room_minor = budget === null || budget.budget_minor === null || budget.used.state === 'unknown' ? null : budget.budget_minor - budget.used.used_minor

  const earlier = pyramid?.earlier ?? []
  const allowed_minor = room_minor === null || leg === null ? null : legRiskMinor({ earlier, perTradeMinor: sizing.per_trade_minor, roomMinor: room_minor })
  const [first] = earlier
  const base = first === undefined
    ? (allowed_minor === null || room_minor === null ? null : { r1_minor: allowed_minor, room0_minor: room_minor })
    : (first === null || first.allowed_risk_minor === null ? null : { r1_minor: first.allowed_risk_minor, room0_minor: first.room_before_minor })

  const blocked: Blocked[] = []
  if (budget === null || budget.budget_minor === null) blocked.push('no-budget')
  else if (budget.used.state === 'unknown') blocked.push('risk-unknown')
  else if (room_minor !== null && room_minor <= 0) blocked.push('budget-exhausted')
  if (budget?.lock?.state === 'active') blocked.push('profit-lock')
  if (pyramid !== null && pyramid.at_risk > 0) blocked.push('earlier-leg')
  if (pyramid !== null && leg !== null && sizing.max_adds !== null && leg - 1 > sizing.max_adds) blocked.push('max-adds')
  if (leg === null) blocked.push('pyramid-unknown')
  else if (room_minor !== null && allowed_minor === null) blocked.push('allowed-unknown')

  const rr_hundredths = input.entryScaled === null || input.stopScaled === null || input.targetScaled === null
    ? null
    : plannedRrHundredths(input.entryScaled, input.stopScaled, input.targetScaled)
  const rr_min = input.setupRrMinHundredths !== null ? { hundredths: input.setupRrMinHundredths, source: 'setup' as const }
    : sizing.rr_min_hundredths !== null ? { hundredths: sizing.rr_min_hundredths, source: 'account' as const } : null
  const below = leg === 1 && rr_hundredths !== null && rr_min !== null && rr_hundredths < rr_min.hundredths

  return {
    leg, room_minor, allowed_minor,
    q_hundredths: base === null ? null : qHundredths(base),
    blocked,
    size: sizeOf(input, blocked.length > 0 ? null : allowed_minor),
    rr_hundredths,
    rr: rr_hundredths === null ? null : below ? (input.fixedExitPlan ? 'below-fixed-plan' : 'below') : 'ok',
    rr_min,
  }
}

/** A size is shown only for an entry that is allowed: lots beside "no entry" would read as an invitation. */
function sizeOf(input: SizingInput, allowedMinor: number | null): Size {
  const { instrument, entryScaled, stopScaled, direction } = input
  if (instrument === null || entryScaled === null || stopScaled === null) return { state: 'waiting' }
  if (direction === 'LONG' ? stopScaled >= entryScaled : stopScaled <= entryScaled) return { state: 'stop-side' }
  if (allowedMinor === null || input.weightBp === null) return { state: 'waiting' }
  const sized = sizeLeg(instrument, entryScaled, stopScaled, allowedMinor, input.sizing.commissions[input.symbol] ?? null, input.weightBp)
  return sized.ok
    ? { state: 'sized', volume_lots_hundredths: sized.volume_lots_hundredths, risk_minor: sized.risk_actual_minor, cost_known: sized.cost_known }
    : { state: 'too-small' }
}
