import { moveText, ratioText } from '../../../shared/sp2l/context-text.ts'
import type { DayContext, DayContextInput, DayContextValue } from '../../../shared/schemas/day-context.ts'
import type { ContextProposalRow } from '../../../shared/schemas/signal.ts'

/**
 * **The 09:30 proposal as CTX-1's control shows it** (SIG-A item 1, D-855). Pure.
 *
 * «پیشنهاد: ترند صعودی (0.77 · 11.9 ATR)» — the label and the two figures, ratio to hundredths and move to tenths, Latin
 * digits (P1). One press accepts it: a NORMAL call, `{ context, note: '', source: 'PROPOSAL', symbol }` — the proposal's own
 * symbol (DAY-SYMBOLS-1, D-1216) — through CTX-1's own POST — his call stays
 * the only context in force, and the proposal is never one. The press is offered only while the day takes a call and
 * the call in force is not already the proposal's. «نامعلوم» proposes nothing, so it offers nothing.
 */
export type ProposalShown =
  | { readonly state: 'unknown' }
  | {
    readonly state: 'proposed'
    readonly label: DayContextValue
    /** The instrument whose bars it read — on the line, so a proposal from another symbol is never taken for gold's (D-859). */
    readonly symbol: string
    readonly ratio: string
    readonly move: string
    readonly accept: DayContextInput | null
  }

export function proposalShown(proposal: ContextProposalRow | null, current: DayContextValue | null, editable: boolean, superseded = false): ProposalShown | null {
  if (proposal === null) return null
  if (proposal.label === 'UNKNOWN' || proposal.ratio_bp === null || proposal.move_atr_hundredths === null) return { state: 'unknown' }
  const label = proposal.label
  return {
    state: 'proposed', label, symbol: proposal.symbol, ratio: ratioText(proposal.ratio_bp), move: moveText(proposal.move_atr_hundredths),
    accept: editable && !superseded && current !== label ? { context: label, note: '', source: 'PROPOSAL', symbol: proposal.symbol } : null,
  }
}

/**
 * **Whether a reading newer than the 09:30 proposal exists** (UX-12 item 3, his note #N-86QQX item 3, screenshot 2;
 * D-1093) — then the proposal is the day's reference line (D-1019) and never a press: «پذیرفتن» is drawn only for the
 * newest reading. Newer is a re-check he adopted, measured after the proposal was computed (a `RECHECK` call's
 * `measured_at`), or a re-check's measured label on screen now, which carries its own «پذیرفتن».
 *
 * The stale press came from neither a cache nor a second source: the day holds one proposal, and its press was offered
 * whenever the call in force differed from it — so the call the 11:40 re-check made («رنج») brought back the morning's
 * «ترند صعودی … پذیرفتن», an older reading offered over a newer one. Instants are compared as instants (`Date.parse`:
 * each carries its own offset), never as strings.
 */
export function newerReadingThan(
  proposal: Pick<ContextProposalRow, 'computed_at'> | null,
  calls: readonly Pick<DayContext, 'source' | 'measured_at'>[],
  recheckOnScreen: boolean,
): boolean {
  if (proposal === null) return false
  if (recheckOnScreen) return true
  const computedMs = Date.parse(proposal.computed_at)
  return calls.some((call) => call.source === 'RECHECK' && call.measured_at !== null && Date.parse(call.measured_at) > computedMs)
}

// The two figures' text lives in `shared/` since PREP-1, where the prep card's server text reads it too.
export { moveText, ratioText }
