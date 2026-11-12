import { CARD_KINDS, kindLinkDepth } from '../../shared/card-kinds/index.ts'
import { assignRefs } from '../../shared/card-ref/ref.ts'
import type { Card } from '../../shared/schemas/card.ts'

/*
 * The order a restore inserts cards in — moved out of `restore.ts` on 23B-3, when the broker clock's history joined the
 * restore and took that file past the ~250-line rule. Moved, not reshaped.
 */

/**
 * **Every card after every card it may link to** — ordered by `kindLinkDepth` (0014, day 23B-1c).
 *
 * `journal.json` lists cards in `listAllCards` order — account, day, position, id — which is a
 * serialisation order and knows nothing about references. Both link columns are foreign keys to `cards`
 * itself, checked on every INSERT, and a card is free to sit *before* the card it points at in that order:
 * moved to an earlier day tab, or back-filled onto one. Inserted as listed, its INSERT meets a card that is
 * not there yet and the whole restore refuses — **a valid backup that cannot be put back**, which is the
 * one thing a backup must never be.
 *
 * Until 0014 two passes were enough: "no link, then a link", because a card linked *to* never carried a
 * link itself. `settles_card_id` ended that — a plan, the trade recorded from it, the result settling that
 * trade is a chain of three, and a result has no `from_plan_card_id`, so the two-pass order put it in the
 * first pass, before its trade. Ordering by the **kind's** depth is exact rather than lucky: every link
 * points at a kind strictly shallower than its own (that is how the depth is defined, and the registry's
 * test holds the links acyclic), so every target is already in. `sort` is stable, so within a depth the
 * file's order is kept.
 */
export function linkedCardsLast(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => kindLinkDepth(a.kind) - kindLinkDepth(b.kind))
}

/**
 * **A backup written before 0067 gets the refs 0067 would have given** (NOTE-1B, D-975) — before the insert loop, by
 * `assignRefs`, the function and the order 0067's backfill uses (earliest written first), with the file's own refs taken
 * first. Assigned on insert instead, the cards would get theirs in link order and the same card could come back with
 * another id (design review G). A file written since 0067 holds every ref, and this changes nothing.
 */
export function withRecordedRefs(cards: readonly Card[]): Card[] {
  const taken = new Set(cards.flatMap((card) => (card.ref === null ? [] : [card.ref])))
  const missing = cards.filter((card) => card.ref === null).map((card) => ({ id: card.id, created_at: card.created_at, letter: CARD_KINDS[card.kind].refLetter }))
  const given = assignRefs(missing, taken)
  return cards.map((card) => (card.ref === null ? { ...card, ref: given.get(card.id) ?? null } : card))
}
