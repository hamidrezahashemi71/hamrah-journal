import type { ReactNode } from 'react'

/**
 * A `#trade`'s pyramid and leg (5L-B2) — `FARSI_COPY_REVIEW.md` §43, PROPOSED around the words he ruled. An option of a
 * select is plain text, so those three are strings; `e2e/screen-vs-row.ts` finds the two boxes by their labels.
 */
const words = {
  pyramid: 'Pyramid',
  pyramidHint: 'Which pyramid this trade is a leg of. The sync proposes it from MetaTrader; correct it here.',
  own: 'This trade begins it',
  other: (time: string): string => `The pyramid of the trade at ${time}`,
  kept: (ticket: string): string => `Pyramid ${ticket}`,
  leg: 'Leg',
  legHint: '1 is the first leg, 2 the first add.',
  legError: 'Enter a whole leg number from 1 to 99, like 2.',
  /** On the card: only an add says so. */
  line: (leg: string): ReactNode => `Pyramid · leg ${leg}`,
}

export default words
