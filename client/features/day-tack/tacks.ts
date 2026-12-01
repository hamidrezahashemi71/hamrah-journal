import type { Card } from '../../../shared/schemas/card.ts'
import type { TackPlace } from '../../../shared/schemas/day-tack.ts'

/** **A day's tacked cards, in the order he tacked them** (DAY-PIN-1, D-1117) — whatever the list's own order or its filter. */
export function tackedOf<T extends Pick<Card, 'day_tack'>>(cards: readonly T[]): T[] {
  return cards.flatMap((card) => (card.day_tack === null ? [] : [{ card, place: card.day_tack }]))
    .sort((a, b) => a.place - b.place).map(({ card }) => card)
}

/** What he pressed, held only while the card still says what it said when he pressed it: the day's re-read then wins (★'s rule). */
export interface Pressed {
  readonly from: TackPlace | null
  readonly to: boolean
}

/**
 * **His press, while it still speaks for the card** — dropped for good once the day's re-read moved the card's place, never merely
 * passed over: a tacked card has two presses (its own and its top row's), and one kept from before would say its word again the
 * moment the other put the place back to where that press had found it.
 */
export function pressStill(pressed: Pressed | null, place: TackPlace | null): Pressed | null {
  return pressed !== null && pressed.from === place ? pressed : null
}

export function isTacked(place: TackPlace | null, pressed: Pressed | null): boolean {
  return pressed !== null && pressed.from === place ? pressed.to : place !== null
}
