import type { TackPlace } from '../../shared/schemas/day-tack.ts'

/**
 * **Which place a tacked card takes in its day** (DAY-PIN-1, D-1117) — pure: the places held are handed in as the caller read
 * them (the index's own predicate, never the page's), nothing here reads or writes. A place is the order he tacked them in,
 * so a day's top is drawn 1 then 2 and no second column says so.
 */
export interface HeldPlace {
  readonly id: string
  readonly place: TackPlace
  /** The page can show it. False for a #live whose trade is in the bin: on no page, its place still held by the index. */
  readonly shown: boolean
}

/** One card's place, written; null lets it go. */
export interface TackMove {
  readonly id: string
  readonly place: TackPlace | null
}

export type TackDecision =
  /** Two other cards he can see hold the day's two places — in place order. */
  | { readonly refused: readonly [HeldPlace, HeldPlace] }
  /** The card takes `place`, **after** `moves` are written, one statement each and in order: SQLite asks UNIQUE per statement. */
  | { readonly refused: null; readonly place: TackPlace; readonly moves: readonly TackMove[] }

/** Let go of `gone`, in the moves' own shape. */
const letGo = (gone: HeldPlace): TackMove => ({ id: gone.id, place: null })

/** The card takes 2, behind the one that stays — which steps up to 1 first. */
function behind(stays: HeldPlace, before: readonly TackMove[] = []): TackDecision {
  return { refused: null, place: 2, moves: stays.place === 1 ? before : [...before, { id: stays.id, place: 1 }] }
}

/**
 * The places after a tack. **A holder no page shows gives way only when it stands in the way** — both places held, one of them by
 * a card he can neither see nor let go — and then **one of them, never both** (data-integrity-reviewer M1, twice): while a place
 * is free it keeps its own, and comes back with its trade as it was.
 */
export function tackPlacesAfter(held: readonly HeldPlace[], cardId: string): TackDecision {
  const own = held.find((one) => one.id === cardId)
  if (own !== undefined) return { refused: null, place: own.place, moves: [] }
  const [first, second] = [...held].sort((a, b) => a.place - b.place)
  if (first === undefined) return { refused: null, place: 1, moves: [] }
  if (second === undefined) return behind(first)
  const gone = [second, first].find((one) => !one.shown)
  return gone === undefined ? { refused: [first, second] } : behind(gone === first ? second : first, [letGo(gone)])
}

/**
 * **Where a card taken back from the bin stands**: at its own place while nobody has taken it — or while both are held and the one
 * there is hidden, which gives way; nothing else moves — else as a tack would put it. Refused only when two cards he can see hold both.
 */
export function tackPlacesOnRestore(held: readonly HeldPlace[], cardId: string, own: TackPlace): TackDecision {
  const there = held.find((one) => one.place === own)
  if (there === undefined) return { refused: null, place: own, moves: [] }
  return held.length > 1 && !there.shown ? { refused: null, place: own, moves: [letGo(there)] } : tackPlacesAfter(held, cardId)
}
