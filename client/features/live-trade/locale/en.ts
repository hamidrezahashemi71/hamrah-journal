import type { ReactNode } from 'react'

import sign from './sign-en.ts'

/**
 * An open `#trade`'s live lines (FIELD-1B) — `FARSI_COPY_REVIEW.md` §69, **PROPOSED**. `Bid`, `Ask` and `R` are
 * MetaTrader's and the journal's own names and stay as they are in both languages; figures stay Latin.
 */
const en = {
  start: 'Live price',
  stop: 'Stop',
  /** The button's tooltip: what it does, and that nothing is kept. */
  startHint: 'Read the price from MetaTrader while this card is open. Nothing is saved.',
  quote: (bid: string, ask: string, age: string): ReactNode => `Bid ${bid} · Ask ${ask} (${age} ago)`,
  stale: 'old',
  unreachable: 'MetaTrader cannot be reached.',
  unavailable: 'MetaTrader gives no live figure for this position right now.',
  closed: 'This position is closed in MetaTrader.',
  mismatch: 'The position MetaTrader holds under this ticket is not this card’s symbol and side.',
  pnl: 'Floating P/L',
  toBreakEven: 'To break-even',
  breakEvenAt: (price: string): ReactNode => `(break-even ${price})`,
  locked: 'Locked by the current SL',
  noStop: 'No SL',
  costUnknown: 'This trade’s commission is not known, so it is not counted in these figures.',
  next: {
    title: 'Next add',
    distance: 'SL distance',
    allBreakEven: 'Every earlier leg is at break-even.',
    legNotYet: (leg: string): ReactNode => `Leg ${leg} is not at break-even yet.`,
    someNotYet: 'An earlier leg is not at break-even yet.',
    maxAdds: 'Maximum adds reached.',
    belowMin: 'An add is not possible at this distance.',
    todayOnly: 'Today only, with the guard on.',
    plan: 'Plan',
    planHint: 'Open a plan with these figures. Nothing is saved until you save it.',
  },
  settings: {
    title: 'Live price',
    note: 'How often an open trade card reads MetaTrader once «Live price» is pressed on it. This browser only.',
    every: 'Every',
    choices: { 30000: '30 s', 60000: '1 min', 120000: '2 min', 300000: '5 min' },
  },
  /** A #trade's live sign in its kind's chip (UX-13 item 3, §166 rows 2–4): `sign-en.ts`. */
  sign,
}

export default en
