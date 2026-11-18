import { moveText, ratioText } from '../../../shared/sp2l/context-text.ts'
import type { DayContextInput, DayContextValue } from '../../../shared/schemas/day-context.ts'
import type { ContextProposalRow } from '../../../shared/schemas/signal.ts'

/**
 * **The 09:30 proposal as CTX-1's control shows it** (SIG-A item 1, D-855). Pure.
 *
 * «پیشنهاد: ترند صعودی (0.77 · 11.9 ATR)» — the label and the two figures, ratio to hundredths and move to tenths, Latin
 * digits (P1). One press accepts it: a NORMAL call, `{ context, note: '', source: 'PROPOSAL' }`, through CTX-1's own POST — his call stays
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

export function proposalShown(proposal: ContextProposalRow | null, current: DayContextValue | null, editable: boolean): ProposalShown | null {
  if (proposal === null) return null
  if (proposal.label === 'UNKNOWN' || proposal.ratio_bp === null || proposal.move_atr_hundredths === null) return { state: 'unknown' }
  const label = proposal.label
  return {
    state: 'proposed', label, symbol: proposal.symbol, ratio: ratioText(proposal.ratio_bp), move: moveText(proposal.move_atr_hundredths),
    accept: editable && current !== label ? { context: label, note: '', source: 'PROPOSAL' } : null,
  }
}

// The two figures' text lives in `shared/` since PREP-1, where the prep card's server text reads it too.
export { moveText, ratioText }
