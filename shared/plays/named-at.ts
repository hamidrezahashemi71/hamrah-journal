/**
 * **Was a trade's play named only after it had closed?** (SETUP-BULK-1, D-1187; his ruling of 2026-12-02 11:16: by timing,
 * whether changed in bulk or by hand.) A play put on a trade whose result is known is not evidence that the play was
 * chosen before the trade (RESEARCH_RULES R1–R2), so «آمار», the challenge and the exports tell the two apart.
 *
 * Nothing is stored: every play a card ever had is in its history, from its creation. Pure — the repository reads the
 * account's book (`server/repository/setup-history.ts`), this judges it.
 */

/** One change of a card's play — its creation's first play among them — and when it was written. */
export interface PlayChange {
  readonly at: string
  readonly to: string | null
}

/** A live card of the account: the play it names now, the plan it was recorded from, its ticket, its pyramid's id. */
export interface PlayCard {
  readonly id: string
  readonly setup_id: string | null
  readonly from_plan_card_id: string | null
  readonly mt5_ticket: string | null
  readonly pyramid_id: string | null
}

/** A live card that settles another: the trade it settles, and when. */
export interface PlayExit {
  readonly settles_card_id: string
  readonly occurred_at: string
}

export interface PlayBook {
  readonly cards: readonly PlayCard[]
  readonly exits: readonly PlayExit[]
  /** Each card's plays in the order written, by card id — for a card in the bin too: a binned plan said what it said. */
  readonly histories: ReadonlyMap<string, readonly PlayChange[]>
}

/**
 * **The play a card named at an instant** (in epoch milliseconds): its last change written at or before it, by the order
 * written. Null when it named none by then — and when it was not written yet, which says the same: nothing was named.
 * Compared as instants, never as text: a card's times carry his offset, the history's are UTC.
 */
export function playAt(changes: readonly PlayChange[], instant: number): string | null {
  return changes.filter((change) => Date.parse(change.at) <= instant).at(-1)?.to ?? null
}

/**
 * **The trades whose play was named after they closed.** Of a trade with at least one exit that names a play now:
 * - the moment it is judged at is its FIRST exit — the first moment any part of its outcome was known;
 * - it is marked when its play now is neither the play it had then nor the play its plan had then (a trade linked to its
 *   plan after the close takes a play the plan already held: that play was chosen before);
 * - **a later leg with no play of its own takes leg 1's verdict whole** (D-412: a position is one trade), so a position is
 *   never counted in both tables. A leg with a play of its own is judged alone — and what it had before that play is
 *   what it then read of leg 1. Leg 1 is the live card whose ticket is the pyramid's id, as `tradeFacts` finds it.
 *
 * An open trade is never marked, nor one that names no play. «Main» is a play like any other, and so is another version
 * of the same play. An undo that puts the old play back takes the mark off by itself.
 */
export function namedAfterClose(book: PlayBook): ReadonlySet<string> {
  const byTicket = new Map(book.cards.flatMap((card) => (card.mt5_ticket === null ? [] : [[card.mt5_ticket, card] as const])))
  const firstExits = firstExitsOf(book.exits)
  const at = (cardId: string, instant: number): string | null => playAt(book.histories.get(cardId) ?? [], instant)
  const firstLegOf = (card: PlayCard): PlayCard | null => {
    const first = card.pyramid_id === null ? undefined : byTicket.get(card.pyramid_id)
    return first === undefined || first.id === card.id ? null : first
  }

  const judged = (card: PlayCard): boolean => {
    const closed = firstExits.get(card.id)
    if (closed === undefined || card.setup_id === null) return false
    const first = firstLegOf(card)
    const then = at(card.id, closed) ?? (first === null ? null : at(first.id, closed))
    const planned = card.from_plan_card_id === null ? null : at(card.from_plan_card_id, closed)
    return card.setup_id !== then && card.setup_id !== planned
  }
  const marked = (card: PlayCard): boolean => {
    if (!firstExits.has(card.id)) return false
    const first = card.setup_id === null ? firstLegOf(card) : null
    return judged(first ?? card)
  }
  return new Set(book.cards.filter(marked).map((card) => card.id))
}

/** Each settled card's earliest exit, in epoch milliseconds. */
function firstExitsOf(exits: readonly PlayExit[]): ReadonlyMap<string, number> {
  const firsts = new Map<string, number>()
  for (const exit of exits) {
    const at = Date.parse(exit.occurred_at)
    firsts.set(exit.settles_card_id, Math.min(at, firsts.get(exit.settles_card_id) ?? at))
  }
  return firsts
}
