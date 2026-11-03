import { CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/**
 * **What one card dropped on an older one means, by their two kinds** (LIVE-1 AMENDMENT A, owner's ruling 5a of
 * 2026-11-02 14:42: "where a defined semantic link exists between the two kinds, the drop SETS that link; every other
 * pair is narrative-only — one gesture, one meaning").
 *
 * The defined links are the registry's four link fields, read in either direction — the card that holds the column may
 * be the one dragged (a plan dropped on the analysis above it) or the one dropped on (an analysis written after its
 * plan, dropped up onto it). How his drop may treat each is the registry's to say here, so no kind is named outside:
 * - `drawnFrom` (a plan's `analysis_card_id`) — his to set and to change (0030): the drop sets it, and a detach clears it
 *   while it still names that card;
 * - `linkedFrom` (a trade's `from_plan_card_id`) — write-once (11c′): the drop sets it through the plan link's own rules
 *   when it is empty, is refused when it names another plan, and a detach never clears it;
 * - `settles` (a result's `settles_card_id`) and `liveOf` (a #live's `live_of_card_id`) — never his: the sync writes the
 *   one and a #live's birth the other, so the drop is refused unless the link already names the card it is dropped on.
 */
export type AttachLinkField = 'drawnFrom' | 'linkedFrom' | 'settles' | 'liveOf'

export type AttachRule = 'set-and-clear' | 'set-once' | 'already-only'

export const ATTACH_RULES: Readonly<Record<AttachLinkField, AttachRule>> = {
  drawnFrom: 'set-and-clear',
  linkedFrom: 'set-once',
  settles: 'already-only',
  liveOf: 'already-only',
}

/** The column behind each link field — the promise `index.test.ts` holds between the two. */
export const ATTACH_LINK_COLUMNS = {
  drawnFrom: 'analysis_card_id',
  linkedFrom: 'from_plan_card_id',
  settles: 'settles_card_id',
  liveOf: 'live_of_card_id',
} as const satisfies Record<AttachLinkField, string>

export type AttachMeaning =
  | { readonly link: null }
  | { readonly link: AttachLinkField; readonly holder: 'child' | 'parent'; readonly rule: AttachRule; readonly column: (typeof ATTACH_LINK_COLUMNS)[AttachLinkField] }

const FIELDS: readonly AttachLinkField[] = ['drawnFrom', 'linkedFrom', 'settles', 'liveOf']

/** The pair's link, and which of the two cards holds its column — or `{ link: null }`: narrative only. */
export function attachMeaning(child: CardKindId, parent: CardKindId): AttachMeaning {
  for (const field of FIELDS) {
    const holder = CARD_KINDS[child][field] === parent ? 'child' : CARD_KINDS[parent][field] === child ? 'parent' : null
    if (holder !== null) return { link: field, holder, rule: ATTACH_RULES[field], column: ATTACH_LINK_COLUMNS[field] }
  }
  return { link: null }
}

/** **A card whose place is its link** — a #live is drawn under its own trade, so it is never dragged or detached. */
export function placedByItsLink(id: CardKindId): boolean {
  return CARD_KINDS[id].liveOf !== null
}
