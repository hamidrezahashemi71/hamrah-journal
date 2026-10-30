import type { DraftView, EveningDraft } from '../../../shared/ai/evening.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **The day's newest evening draft, beside the cards as they are now** (AI-1C, D-827). Pure: the caller reads the draft
 * and the day's live cards. A proposal for a card deleted since is left out — there is nothing left to apply it to.
 */
export function draftView(draft: EveningDraft, madeAt: string, cards: readonly Card[]): DraftView {
  const byId = new Map(cards.map((card) => [card.id, card]))
  const time = (card: Card): string => card.occurred_at.slice(11, 16)
  const label = (card: Card): string => `${card.symbol ?? '?'} ${card.direction ?? '?'}`
  return {
    made_at: madeAt,
    best: draft.best,
    mistake: draft.mistake,
    tomorrow: draft.tomorrow,
    trades: draft.trades.flatMap((proposal) => {
      const card = byId.get(proposal.card_id)
      if (card === undefined) return []
      const closing = cards.filter((one) => one.settles_card_id === card.id).at(-1) ?? null
      return [{
        card_id: card.id, time: time(card), label: label(card), mistake_tags: card.mistake_tags ?? [], proposed_mistakes: proposal.mistakes,
        closing: closing === null ? null : { card_id: closing.id, exit_why: closing.exit_why }, proposed_exit_why: closing === null ? null : proposal.exit_why,
      }]
    }),
    plans: draft.plans.flatMap((proposal) => {
      const card = byId.get(proposal.card_id)
      return card === undefined ? [] : [{ card_id: card.id, time: time(card), label: label(card), verdict: card.hypo_outcome, line: proposal.line }]
    }),
  }
}
