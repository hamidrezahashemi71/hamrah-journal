import { attachMeaning, ATTACH_LINK_COLUMNS, placedByItsLink, type AttachLinkField } from '../card-kinds/attach.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import { compareKeys, listKey, type FeedCard } from '../feed-move/order.ts'

/**
 * **Whether one card may be drawn under another, and what the drop writes** (LIVE-1 AMENDMENT A, owner's rulings of
 * 2026-11-02 14:39 and 14:42). Pure: the server asks it before it writes (and is the authority), the client before it
 * lets a drop land or lists a card under «وصل کردن به…» — one rule, so the two cannot disagree.
 *
 * - **Upward only** (A 2): the card it is dropped on must be older — strictly before it in the order the day is READ in
 *   (`listKey`, FEED-MOVE-1, D-1180): its time, or the place he moved it to. Attaching changes no place; it only nests.
 * - Both of one account and one journal day, neither in the bin, never itself, and never under its own descendant —
 *   a time edited after an attach could otherwise close a loop, so the chain is walked, not trusted.
 * - **A #live is never dragged**: its place is its own trade (`placedByItsLink`).
 * - **One gesture, one meaning** (A 5a): where the two kinds have a link (`attachMeaning`), the drop sets it — or is
 *   refused when the link is not his to set and names another card.
 */
export interface AttachCard extends FeedCard {
  readonly kind: CardKindId
  readonly account_id: string
  readonly day: string
  readonly deleted_at: string | null
  readonly analysis_card_id: string | null
  readonly from_plan_card_id: string | null
  readonly settles_card_id: string | null
  readonly live_of_card_id: string | null
}

export const ATTACH_REFUSALS = ['SELF', 'PLACED_BY_LINK', 'DELETED', 'OTHER_ACCOUNT', 'OTHER_DAY', 'NOT_ABOVE', 'CYCLE', 'LINK_ELSEWHERE', 'LINK_NOT_HIS'] as const
export type AttachRefusal = (typeof ATTACH_REFUSALS)[number]

/** The link a drop sets, on the card that holds its column. */
export interface LinkWrite {
  readonly cardId: string
  readonly field: AttachLinkField
  readonly column: (typeof ATTACH_LINK_COLUMNS)[AttachLinkField]
  readonly value: string
}

function linkOf(card: AttachCard, column: (typeof ATTACH_LINK_COLUMNS)[AttachLinkField]): string | null {
  return card[column]
}

/** What the caller read for the rule: the server in SQL, the client in the day it holds. */
export interface AttachFacts {
  /** The ids from `parent` upward through its own `attached_to_card_id`s. */
  readonly parentChain: readonly string[]
  /** The day's live cards, all of them — never only those a filter shows: what `listKey` reads. */
  readonly day: readonly FeedCard[]
  /**
   * `undo`: the fifteen seconds after a detach, putting back what it took out — asked everything but the direction, for a parent
   * re-timed or moved since would refuse its own child (D-1180); a record alone is still asked it, below. Every other attach is
   * `whole`.
   */
  readonly asked: 'whole' | 'undo'
  /**
   * Read for an undo: the card is, or carries in any state, what MetaTrader wrote. Its undo is asked the direction after all — or
   * detach, move, undo would draw a record past others, which no move may (`HOLDS_RECORD`, D-1181).
   */
  readonly carriesRecord?: boolean
}

/** Why `child` may not be drawn under `parent` — or null. */
export function attachRefusal(child: AttachCard, parent: AttachCard, { parentChain, day, asked, carriesRecord = false }: AttachFacts): AttachRefusal | null {
  if (child.id === parent.id) return 'SELF'
  if (placedByItsLink(child.kind)) return 'PLACED_BY_LINK'
  if (child.deleted_at !== null || parent.deleted_at !== null) return 'DELETED'
  if (child.account_id !== parent.account_id) return 'OTHER_ACCOUNT'
  if (child.day !== parent.day) return 'OTHER_DAY'
  const waived = asked === 'undo' && !carriesRecord
  if (!waived && compareKeys(listKey(parent, day), listKey(child, day)) >= 0) return 'NOT_ABOVE'
  if (parentChain.includes(child.id)) return 'CYCLE'
  const meaning = attachMeaning(child.kind, parent.kind)
  if (meaning.link === null || meaning.rule === 'set-and-clear') return null
  const [holder, other] = meaning.holder === 'child' ? [child, parent] : [parent, child]
  const current = linkOf(holder, meaning.column)
  if (current === other.id) return null
  // Write-once (a trade's plan): set when empty, never re-pointed. Never his (a result's trade): only as it already is.
  if (meaning.rule === 'set-once') return current === null ? null : 'LINK_ELSEWHERE'
  return 'LINK_NOT_HIS'
}

/**
 * **The link an allowed drop sets** — null when the pair is narrative, or the link already names the other card. The undo of a
 * detach sets only an empty one: the detach cleared it while it named this card (`detachLinkClear`), so one that names another
 * was never taken out, and stays (D-1180).
 */
export function attachLinkWrite(child: AttachCard, parent: AttachCard, asked: AttachFacts['asked'] = 'whole'): LinkWrite | null {
  const meaning = attachMeaning(child.kind, parent.kind)
  if (meaning.link === null) return null
  const [holder, other] = meaning.holder === 'child' ? [child, parent] : [parent, child]
  const current = linkOf(holder, meaning.column)
  if (current === other.id || (asked === 'undo' && current !== null)) return null
  return { cardId: holder.id, field: meaning.link, column: meaning.column, value: other.id }
}

/**
 * **The link a detach clears** — only a link his drop may set and clear (`set-and-clear`: a plan's analysis), and only
 * while it still names the other card. A write-once link (a trade's plan) stays: detaching undoes the nesting, never
 * the record of which plan a trade answered (D-row).
 */
export function detachLinkClear(child: AttachCard, parent: AttachCard): Omit<LinkWrite, 'value'> | null {
  const meaning = attachMeaning(child.kind, parent.kind)
  if (meaning.link === null || meaning.rule !== 'set-and-clear') return null
  const [holder, other] = meaning.holder === 'child' ? [child, parent] : [parent, child]
  return linkOf(holder, meaning.column) === other.id ? { cardId: holder.id, field: meaning.link, column: meaning.column } : null
}
