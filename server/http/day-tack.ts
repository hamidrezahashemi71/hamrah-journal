import type { Card } from '../../shared/schemas/card.ts'
import type { TackPlace } from '../../shared/schemas/day-tack.ts'
import type { HeldCard } from '../../shared/schemas/day-tack-refusal.ts'
import type { Db } from '../db/connection.ts'
import { tackPlacesAfter, tackPlacesOnRestore, type TackDecision } from '../domain/day-tack.ts'
import { heldTacks, setTackPlace } from '../repository/card-tack.ts'
import { getCard } from '../repository/cards.ts'
import { getCardInAnyState, restoreCard } from '../repository/deleted-cards.ts'

/**
 * **A card tacked, let go, and taken back with its tack** (DAY-PIN-1, D-1117) — the sequences the routes call, `attachUnder`'s
 * shape: the domain decides, this reads what it needs and writes what it says, one transaction each.
 */
export type TackAnswer = { readonly day_tack: TackPlace | null } | { readonly held: readonly HeldCard[] }

/** One of the two a third is refused for — a card he can see, or the rule would have let it go. */
function heldCard(db: Db, cardId: string): HeldCard {
  const card = getCard(db, cardId)
  if (card === null) throw new Error(`the card ${cardId} holds a place of its day and no page shows it`)
  return { id: card.id, occurred_at: card.occurred_at, kind: card.kind, ref: card.ref }
}

/** The moves first, one statement each, then the card: SQLite asks UNIQUE of every statement, not of the transaction. */
function write(db: Db, cardId: string, decision: TackDecision): TackPlace | null {
  if (decision.refused !== null) return null
  for (const move of [...decision.moves, { id: cardId, place: decision.place }]) {
    if (!setTackPlace(db, move.id, move.place)) throw new Error(`the card ${move.id} did not take place ${String(move.place)} of its day`)
  }
  return decision.place
}

/**
 * **«سنجاق»**: null — no such live card; `held` — the day's two places are two other cards' he can see, named; else the card's
 * place. A card already tacked answers the place it has, and nothing is written.
 */
export function tackCard(db: Db, cardId: string): TackAnswer | null {
  return db.transaction((): TackAnswer | null => {
    const card = getCard(db, cardId)
    if (card === null) return null
    if (card.day_tack !== null) return { day_tack: card.day_tack }
    const decision = tackPlacesAfter(heldTacks(db, card.account_id, card.day), card.id)
    if (decision.refused === null) return { day_tack: write(db, card.id, decision) }
    return { held: decision.refused.map((one) => heldCard(db, one.id)) }
  })()
}

/** **«برداشتن سنجاق»** — false: no such card outside the bin. The other tack keeps its place; the next one renumbers it. */
export const untackCard = (db: Db, cardId: string): boolean => setTackPlace(db, cardId, null)

/**
 * **A card back from the bin, with its tack while there is room** (data-integrity-reviewer MINOR-2, -3): its own place, or the
 * other by a tack's own rule (`tackPlacesOnRestore`); else it comes back untacked and `tack_dropped` says so — true only when two
 * cards he can see hold both. `restoreCard` writes the row live and untacked in one UPDATE, so nothing here can meet the index;
 * the places are read after it, when a restored trade's own #live cards are shown again. Null: no such deleted card.
 */
export function restoreFromBin(db: Db, cardId: string): { card: Card; tack_dropped: boolean } | null {
  return db.transaction(() => {
    const own = getCardInAnyState(db, cardId)?.day_tack ?? null
    const card = restoreCard(db, cardId)
    if (card === null) return null
    if (own === null) return { card, tack_dropped: false }
    const place = write(db, card.id, tackPlacesOnRestore(heldTacks(db, card.account_id, card.day), card.id, own))
    return { card: { ...card, day_tack: place }, tack_dropped: place === null }
  })()
}
