import type { DraftField, DraftTradeView, DraftView } from '../../../shared/ai/evening.ts'
import type { MistakeId } from '../../../shared/mistakes/index.ts'
import type { ExitWhy } from '../../../shared/schemas/exit-why.ts'
import { EMPTY_TEXTS, type ReviewTexts } from './reviewDraft.ts'

/**
 * **Claude's evening draft, as the review form uses it** (AI-1C, D-827). Pure, so every state is a test.
 *
 * - The form **opens with the draft's three lines** — the rating is never drafted. A draft kept in this browser (his
 *   typing) still comes back over it (`ReviewForm`): his words win.
 * - A line is marked «پیش‌نویس Claude» **while it is exactly the draft's**; the first edit takes the mark away, as the
 *   server's flag would on the save (`draftFlags`, D-828).
 */
export function textsOfDraft(draft: Pick<DraftView, DraftField> | null): ReviewTexts {
  return draft === null ? EMPTY_TEXTS : { best: draft.best, mistake: draft.mistake, tomorrow: draft.tomorrow, discipline: '' }
}

export function stillDraft(texts: ReviewTexts, draft: Pick<DraftView, DraftField> | null, field: DraftField): boolean {
  return draft !== null && draft[field] !== '' && texts[field] === draft[field]
}

/** One proposal for one trade: the reason for its close, or the tags it adds — and whether the card already holds it. */
export type Proposal =
  | { readonly what: 'exit'; readonly value: ExitWhy; readonly applied: boolean }
  | { readonly what: 'tags'; readonly values: readonly MistakeId[]; readonly applied: boolean }

/** A trade's proposals: a reason only for a trade that closed, tags only when Claude proposed some. */
export function proposalsOf(trade: DraftTradeView): Proposal[] {
  const exit: Proposal[] = trade.closing === null || trade.proposed_exit_why === null ? [] : [{ what: 'exit', value: trade.proposed_exit_why, applied: trade.closing.exit_why === trade.proposed_exit_why }]
  const tags: Proposal[] = trade.proposed_mistakes.length === 0 ? [] : [{ what: 'tags', values: trade.proposed_mistakes, applied: trade.proposed_mistakes.every((tag) => trade.mistake_tags.includes(tag)) }]
  return [...exit, ...tags]
}
