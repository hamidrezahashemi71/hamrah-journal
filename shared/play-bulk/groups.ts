import type { BulkRow, BulkWhy } from '../schemas/play-bulk.ts'
import { effectiveSetup } from '../setups/index.ts'

/**
 * **What one pasted code moves** (SETUP-BULK-1, D-1189; ruled 2026-12-02 11:16) — pure, over the account's cards that carry a
 * play, the bin's among them.
 *
 * A trade brings the plan it was recorded from and its whole position; a plan brings every trade made from it; each card so
 * brought brings its own, to the end. A position is one trade (D-412), so no leg moves without its legs, and no plan without its
 * trades. **Never followed**: a card drawn under another, a duplicate, the other scenarios of an either/or, the #analysis, a
 * #live, a #result — none of those links is in `BulkCard`, so none can be walked.
 *
 * **Leg 1 is the live card whose ticket is the position's id** — as `ownPress` and `tradeFacts` find it, never by `leg_index`.
 */
export interface BulkCard extends Omit<BulkRow, 'card_id' | 'from' | 'why'> {
  readonly id: string
  /** Takes a position; a card that carries a play and does not is a plan. */
  readonly trade: boolean
  /** The play it names itself. */
  readonly setup_id: string | null
  readonly from_plan_card_id: string | null
  readonly mt5_ticket: string | null
  readonly pyramid_id: string | null
  readonly leg_index: number | null
  readonly binned: boolean
  /** Holds answers to its play's checklist. */
  readonly answers: boolean
  /** A position MetaTrader holds, not closed whole (`isOpenTrade`). */
  readonly open: boolean
}

export interface BulkMember {
  readonly card: BulkCard
  /** What brought it; null for a card he pasted. */
  readonly why: BulkWhy | null
  /** A pair he named one side of: the plan of a pasted trade, a trade of a pasted plan. */
  readonly beside: boolean
}

export type BulkGroup = readonly BulkMember[]

export interface BulkBook {
  readonly get: (id: string) => BulkCard | null
  readonly planOf: (card: BulkCard) => BulkCard | null
  readonly tradesOf: (card: BulkCard) => readonly BulkCard[]
  /** The other cards of its position, whatever their state; none for a plan, or a trade with no ticket and no position. */
  readonly legsOf: (card: BulkCard) => readonly BulkCard[]
  /** The live leg 1 of a later leg; null for leg 1 itself, a lone trade, a plan — and a leg whose leg 1 no live card holds. */
  readonly firstLegOf: (card: BulkCard) => BulkCard | null
}

function groupBy(cards: readonly BulkCard[], key: (card: BulkCard) => string | null): ReadonlyMap<string, readonly BulkCard[]> {
  const by = new Map<string, BulkCard[]>()
  for (const card of cards) {
    const at = key(card)
    if (at !== null) by.set(at, [...(by.get(at) ?? []), card])
  }
  return by
}

export function bulkBook(cards: readonly BulkCard[]): BulkBook {
  const byId = new Map(cards.map((card) => [card.id, card]))
  const byPlan = groupBy(cards, (card) => card.from_plan_card_id)
  const byPosition = groupBy(cards, (card) => card.pyramid_id)
  const byTicket = groupBy(cards, (card) => card.mt5_ticket)
  return {
    get: (id) => byId.get(id) ?? null,
    planOf: (card) => (card.from_plan_card_id === null ? null : (byId.get(card.from_plan_card_id) ?? null)),
    tradesOf: (card) => byPlan.get(card.id) ?? [],
    legsOf: (card) => {
      // By the position it names and by its own ticket, so the tie reads the same from either end.
      const legs = [card.pyramid_id, card.mt5_ticket].flatMap((position) => (position === null ? [] : [...(byTicket.get(position) ?? []), ...(byPosition.get(position) ?? [])]))
      return [...new Set(legs)].filter((leg) => leg.id !== card.id)
    },
    firstLegOf: (card) => (card.pyramid_id === null ? null : ((byTicket.get(card.pyramid_id) ?? []).find((first) => !first.binned && first.id !== card.id) ?? null)),
  }
}

/** A card's play today: its own, or its live leg 1's. */
export const playOf = (book: BulkBook, card: BulkCard): string | null => effectiveSetup(card.setup_id, book.firstLegOf(card)?.setup_id ?? null)?.id ?? null

/** A later leg that names no play while a live leg 1 says it for both. */
export const followsLegOne = (book: BulkBook, card: BulkCard): boolean => card.setup_id === null && book.firstLegOf(card) !== null

interface Link {
  readonly card: BulkCard
  readonly why: BulkWhy
}

/** The cards one card brings, each with what brought it: its plan, the trades made from it, its position's other legs. */
function linksOf(book: BulkBook, card: BulkCard): readonly Link[] {
  const plan = book.planOf(card)
  const legOf = (leg: BulkCard): BulkWhy => ({
    by: 'leg',
    ref: card.ref,
    leg: leg.mt5_ticket !== null && leg.mt5_ticket === (card.pyramid_id ?? card.mt5_ticket) ? 1 : leg.leg_index,
    follows: followsLegOne(book, leg),
  })
  return [
    ...(plan === null ? [] : [{ card: plan, why: { by: 'plan', ref: card.ref } as const }]),
    ...book.tradesOf(card).map((trade) => ({ card: trade, why: { by: 'trade', ref: card.ref } as const })),
    ...book.legsOf(card).map((leg) => ({ card: leg, why: legOf(leg) })),
  ]
}

/**
 * The groups the pasted cards stand in, in the order pasted, each card in one group only. The walk goes THROUGH a card in the
 * bin — what it ties together stays tied when it comes back — and leaves it in the group, for `refusal.ts` to judge.
 */
export function groupsOf(book: BulkBook, pastedIds: readonly string[]): readonly BulkGroup[] {
  const pasted = [...new Set(pastedIds)].filter((id) => book.get(id) !== null)
  const why = new Map<string, BulkWhy | null>(pasted.map((id) => [id, null]))
  // Every pasted card first, so a card is said to come from one he named whenever one brings it.
  const queue = [...pasted]
  for (const id of queue) {
    const card = book.get(id)
    if (card === null) continue
    for (const link of linksOf(book, card)) {
      if (why.has(link.card.id)) continue
      why.set(link.card.id, link.why)
      queue.push(link.card.id)
    }
  }
  const named = new Set(pasted)
  const beside = (card: BulkCard): boolean =>
    !named.has(card.id) && ((card.from_plan_card_id !== null && named.has(card.from_plan_card_id)) || book.tradesOf(card).some((trade) => named.has(trade.id)))

  const grouped = new Set<string>()
  return pasted.flatMap((id) => {
    if (grouped.has(id)) return []
    const ids = [id]
    grouped.add(id)
    for (const at of ids) {
      const card = book.get(at)
      for (const link of card === null ? [] : linksOf(book, card)) {
        if (grouped.has(link.card.id)) continue
        grouped.add(link.card.id)
        ids.push(link.card.id)
      }
    }
    const cards = ids.flatMap((at) => book.get(at) ?? [])
    return [inPairs(book, cards).map((card) => ({ card, why: why.get(card.id) ?? null, beside: beside(card) }))]
  })
}

/** Each trade with the plan it came from beneath it, as a pair is read; a plan no trade of the group came from, last. */
function inPairs(book: BulkBook, cards: readonly BulkCard[]): readonly BulkCard[] {
  const ordered = cards.filter((card) => card.trade).flatMap((trade) => {
    const plan = book.planOf(trade)
    return plan === null ? [trade] : [trade, plan]
  })
  return [...new Set([...ordered, ...cards])]
}

export interface BulkMove {
  /** The play it is read under now. */
  readonly from: string | null
  /** Its own column is written. */
  readonly written: boolean
  /** It is read under another play afterwards. */
  readonly changes: boolean
}

/**
 * **What the move does to one live card of a moved group.** Written: a card that names another play or none — except a later leg
 * that names none while its live leg 1 says it, which follows (D-412: "derived on every read, never copied"). A later leg with
 * no live leg 1 is written itself. Were leg 1 itself such a follower, nobody would say it for this one, and it is written.
 * Every live card of the group then reads the target, so it changes exactly when it does not read it now.
 */
export function moveOf(book: BulkBook, card: BulkCard, target: string): BulkMove {
  const first = book.firstLegOf(card)
  const said = card.setup_id === null && first !== null && !followsLegOne(book, first)
  const from = playOf(book, card)
  return { from, written: card.setup_id !== target && !said, changes: from !== target }
}
