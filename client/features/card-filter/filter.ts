import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **The day's filter** (FIELD-1D, D-598) — a view aid only: it decides which of the day's cards are drawn, and nothing
 * else. The day review, the export and the sync preview are the server's reads of the whole day and never see it.
 *
 * Three groups — the kind (with «پلن‌های فعال» as one choice among them, UX-11 item 9), his tags (with «بدون برچسب» as one
 * choice among them), and ★. **OR within a group, AND across groups**; a group with nothing ticked asks nothing. Pure,
 * and no kind is named here: the kinds are the registry's ids, and an open plan is membership of the page's open-plans
 * read (`open`), never a kind test (CLAUDE.md rule 7).
 */
export interface CardFilter {
  readonly kinds: readonly CardKindId[]
  /**
   * «پلن‌های فعال» (UX-11 item 9, his answer of 2026-11-22: one choice): a plan still open — not set aside, expired,
   * closed, missed, closed by the broker or filled, exactly the page's open-plans read — in the day's order.
   */
  readonly openPlans: boolean
  /** Tag ids; a tag no longer offered (archived, or gone with a restore) matches nothing it is asked for. */
  readonly tags: readonly string[]
  /** «بدون برچسب»: a card with no tag. */
  readonly untagged: boolean
  /** «ستاره‌دار». */
  readonly starred: boolean
}

export const EMPTY_FILTER: CardFilter = { kinds: [], openPlans: false, tags: [], untagged: false, starred: false }

/** One choice of the panel — what pressing its name keeps, alone (UX-11 item 10, ruled (c)). */
export type FilterChoice =
  | { readonly of: 'kinds'; readonly id: CardKindId }
  | { readonly of: 'tags'; readonly id: string }
  | { readonly of: 'openPlans' | 'untagged' | 'starred' }

/** The filter that keeps `choice` alone — every other tick cleared. */
export function onlyChoice(choice: FilterChoice): CardFilter {
  switch (choice.of) {
    case 'kinds': return { ...EMPTY_FILTER, kinds: [choice.id] }
    case 'tags': return { ...EMPTY_FILTER, tags: [choice.id] }
    case 'openPlans': return { ...EMPTY_FILTER, openPlans: true }
    case 'untagged': return { ...EMPTY_FILTER, untagged: true }
    case 'starred': return { ...EMPTY_FILTER, starred: true }
  }
}

export function isFilterOn(filter: CardFilter): boolean {
  return filter.kinds.length > 0 || filter.openPlans || filter.tags.length > 0 || filter.untagged || filter.starred
}

function matches(card: Card, cardTags: readonly string[], filter: CardFilter, active: ReadonlySet<string>, open: ReadonlySet<string>): boolean {
  const kindAsked = filter.kinds.length > 0 || filter.openPlans
  if (kindAsked && !filter.kinds.includes(card.kind) && !(filter.openPlans && open.has(card.id))) return false
  if (filter.starred && card.starred !== 1) return false
  if (filter.tags.length === 0 && !filter.untagged) return true
  return (filter.untagged && cardTags.length === 0) || cardTags.some((id) => active.has(id) && filter.tags.includes(id))
}

/**
 * What a card looked like when the filter or the day last changed: its last save, its ★ and its tags — the two that
 * are not card edits count too (D-594), so a card he just tagged out of the filter does not vanish under his hand.
 * And, only while «پلن‌های فعال» is asked, whether it is an open plan (UX-11 item 9): setting a plan aside, or its
 * expiry, is no card edit either, so the plan he just let go of stays, faint, until the filter or the day changes.
 */
export function signatureOf(card: Card, tagIds: readonly string[], open?: boolean): string {
  const base = `${card.updated_at}|${String(card.starred)}|${tagIds.join(',')}`
  return open === undefined ? base : `${base}|${open ? 'open' : 'ended'}`
}

/** `signatureOf` as the filter in force counts it — open-ness only while it is asked. */
export function signatureUnder(card: Card, tagIds: readonly string[], filter: CardFilter, open: ReadonlySet<string>): string {
  return signatureOf(card, tagIds, filter.openPlans ? open.has(card.id) : undefined)
}

/**
 * Whether the kept rule's baseline may be taken, once the day's own read is here: while «پلن‌های فعال» is asked, only
 * with the open plans' read too. Taken over an unread set, a plan he then let go of would read unchanged and vanish
 * (D-1070, the review's finding).
 */
export function baselineReady(filter: CardFilter, open: ReadonlySet<string> | null): boolean {
  return open !== null || !filter.openPlans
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
  /** The ids of the open plans — the page's open-plans read (`recordable`); empty while it is not here. */
  open: ReadonlySet<string> = new Set(),
): FilteredDay {
  const active = new Set(activeTags)
  const shown = cards.flatMap((card) => {
    const cardTags = tags[card.id] ?? []
    if (matches(card, cardTags, filter, active, open)) return [{ card, kept: false }]
    const changed = baseline !== null && baseline.get(card.id) !== signatureUnder(card, cardTags, filter, open)
    return changed ? [{ card, kept: true }] : []
  })
  return { shown, total: cards.length }
}
