import type { ReactNode } from 'react'

import type { SaidRefusal } from '../offer.ts'

/** A card moved in its day's list (FEED-MOVE-1) — `FARSI_COPY_REVIEW.md` §170, APPROVED 2026-12-14. «Undo» and «Close» are the detach strip's own. */
const words = {
  /** The card's «…»: one thread past per press, as drawn on the screen. */
  up: 'One row up',
  down: 'One row down',
  /** The mark's tooltip and name. */
  mark: 'Moved by you — not in time order',
  moved: (seconds: number): ReactNode => `Moved · ${String(seconds)} s`,
  undone: 'Back where it was',
  refused: {
    NESTED: 'Detach it first, then move it.',
    HOLDS_RECORD: 'A trade or a result hangs under this card — detach it first, then move this one.',
    FILTERED: 'A filter is on — clear it to move a card.',
    DAY_CHANGED: 'The day changed meanwhile — look again, then move it.',
    NO_ROOM: 'No room left in this exact spot — drop it one row away first.',
  } satisfies Record<SaidRefusal, string>,
}

export default words
