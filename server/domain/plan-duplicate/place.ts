import type { AttachCard } from '../../../shared/attach/rules.ts'
import { listInstant, type FeedCard } from '../../../shared/feed-move/order.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { NO_PLACE } from '../../../shared/schemas/feed-place.ts'
import { decideAttach } from '../attach/decide.ts'

/**
 * **Where a duplicate is written** (PLAN-DUP-1, D-1116; his ruling of 2026-11-25 15:35) — pure: the cards, the chains and the
 * one reading of the clock are handed in.
 *
 * - **Its source is on today's tab:** on today, placed at now — or at its source's own moment when that is later (the rule is
 *   "strictly before", item 7's) — and drawn under it; a card he moved later in the day counts where the list draws it
 *   (`listInstant`, D-1180). **A duplicate of a duplicate goes under the same source, one level only:** under its source's own
 *   parent when that is a card of the same kind. A parent the attach would refuse (in the bin, moved to another day) is passed
 *   over for the source itself.
 * - **Its source is on another day:** on today, under nothing — the text's one line says where it came from.
 */
export interface DuplicatePlace {
  readonly day: string
  readonly occurred_at: string
  readonly parentId: string | null
}

export interface PlaceFacts {
  /** One reading of the clock: its instant as written, and the local day it is. */
  readonly at: string
  readonly today: string
  readonly sortIndex: number
  readonly source: Card
  /** The card the source is drawn under, live; null for none, or one that is not. */
  readonly sourceParent: Card | null
  readonly chainOf: (id: string) => readonly string[]
  /** Today's live cards: where the list draws the card it goes under. */
  readonly day: readonly FeedCard[]
}

const later = (a: string, b: string): string => (Date.parse(b) > Date.parse(a) ? b : a)

export function duplicatePlace({ at, today, sortIndex, source, sourceParent, chainOf, day }: PlaceFacts): DuplicatePlace | null {
  if (source.day !== today) return { day: today, occurred_at: at, parentId: null }
  const [sourceKind, parentKind] = [source.kind, sourceParent?.kind]
  const candidates = sourceParent !== null && sourceKind === parentKind ? [sourceParent, source] : [source]
  for (const parent of candidates) {
    const occurred_at = later(later(at, source.occurred_at), listInstant(parent, day))
    const child: AttachCard = {
      id: '', kind: source.kind, account_id: source.account_id, day: today, occurred_at, sort_index: sortIndex, deleted_at: null,
      analysis_card_id: null, from_plan_card_id: null, settles_card_id: null, live_of_card_id: null, attached_to_card_id: null, ...NO_PLACE,
    }
    if (decideAttach(child, parent, { parentChain: chainOf(parent.id), day, asked: 'whole' }).refusal === null) return { day: today, occurred_at, parentId: parent.id }
  }
  return null
}
