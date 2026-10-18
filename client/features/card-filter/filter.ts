import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **The day's filter** (FIELD-1D, D-598) — a view aid only: it decides which of the day's cards are drawn, and nothing
 * else. The day review, the export and the sync preview are the server's reads of the whole day and never see it.
 *
 * Three groups — the kind, his tags (with «بدون برچسب» as one choice among them), and ★. **OR within a group, AND across
 * groups**; a group with nothing ticked asks nothing. Pure, and no kind is named here: the kinds are the registry's ids.
 */
export interface CardFilter {
  readonly kinds: readonly CardKindId[]
  /** Tag ids; a tag no longer offered (archived, or gone with a restore) matches nothing it is asked for. */
  readonly tags: readonly string[]
  /** «بدون برچسب»: a card with no tag. */
  readonly untagged: boolean
  /** «ستاره‌دار». */
  readonly starred: boolean
}

export const EMPTY_FILTER: CardFilter = { kinds: [], tags: [], untagged: false, starred: false }

export function isFilterOn(filter: CardFilter): boolean {
  return filter.kinds.length > 0 || filter.tags.length > 0 || filter.untagged || filter.starred
}

function matches(card: Card, cardTags: readonly string[], filter: CardFilter, active: ReadonlySet<string>): boolean {
  if (filter.kinds.length > 0 && !filter.kinds.includes(card.kind)) return false
  if (filter.starred && card.starred !== 1) return false
  if (filter.tags.length === 0 && !filter.untagged) return true
  return (filter.untagged && cardTags.length === 0) || cardTags.some((id) => active.has(id) && filter.tags.includes(id))
}

/**
 * What a card looked like when the filter or the day last changed: its last save, its ★ and its tags — the two that
 * are not card edits count too (D-594), so a card he just tagged out of the filter does not vanish under his hand.
 */
export function signatureOf(card: Card, tagIds: readonly string[]): string {
  return `${card.updated_at}|${String(card.starred)}|${tagIds.join(',')}`
}

export interface FilteredDay {
  /** The cards drawn, in the day's order; `kept` marks one shown only because he changed it in this view. */
  readonly shown: readonly { readonly card: Card; readonly kept: boolean }[]
  /** Every card of the day — the M of «N از M». */
  readonly total: number
}

/**
 * **Which of the day's cards to draw.** A card that does not match is still drawn — faint, `kept` — when he created or
 * changed it since `baseline` was taken (plan dialog Q3): the filter never makes a card he just saved disappear. With
 * no baseline yet (the day is still arriving) nothing is kept.
 */
export function filterDay(
  cards: readonly Card[],
  tags: Readonly<Record<string, readonly string[]>>,
  filter: CardFilter,
  activeTags: readonly string[],
  baseline: ReadonlyMap<string, string> | null,
): FilteredDay {
  const active = new Set(activeTags)
  const shown = cards.flatMap((card) => {
    const cardTags = tags[card.id] ?? []
    if (matches(card, cardTags, filter, active)) return [{ card, kept: false }]
    const changed = baseline !== null && baseline.get(card.id) !== signatureOf(card, cardTags)
    return changed ? [{ card, kept: true }] : []
  })
  return { shown, total: cards.length }
}
