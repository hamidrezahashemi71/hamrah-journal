import type { ReactNode } from 'react'

/** «هشدار قیمت» (5L-D part B) — `FARSI_COPY_REVIEW.md` §61, PROPOSED. Figures arrive formatted, Latin. */
const words = {
  open: 'Price alert',
  title: 'Price alert',
  symbol: 'Symbol',
  price: 'Price',
  priceHint: (decimals: string): string => `At this symbol’s own ${decimals} decimals, like MetaTrader shows it.`,
  priceError: 'Enter a price like 3358.40, at this symbol’s decimals.',
  direction: 'Alert me when the price',
  up: 'reaches it from below (Ask ≥)',
  down: 'reaches it from above (Bid ≤)',
  either: 'reaches it either way',
  note: 'Note',
  noteHint: 'Optional, up to 60 characters.',
  multiDay: 'Multi-day',
  multiDayHint: 'Otherwise it expires when the broker’s day ends.',
  fromCard: 'Set from this card: it is linked to it.',
  save: 'Set alert',
  saving: 'Setting…',
  saveError: 'Could not set the alert.',
  refused: {
    'already-above': 'The Ask is already at or above this price.',
    'already-below': 'The Bid is already at or below this price.',
    'at-level': 'The price is at this level right now.',
    'unknown-symbol': 'This account does not define this symbol.',
    'bad-price': 'Enter a price like 3358.40, at this symbol’s decimals.',
    'no-clock': 'The broker’s clock has not been measured for this account yet: sync a day from MetaTrader first.',
    'not-armable': 'It is already active.',
  },
  list: 'Price alerts',
  noSymbols: 'This account defines no symbol yet, so no price alert can be set.',
  state: {
    armed: 'Active',
    fired: (at: string, price: string): ReactNode => `Fired ${at} at ${price}`,
    expired: 'Expired',
  },
  multiDayMark: 'multi-day',
  rearm: 'Arm again',
  remove: 'Delete',
  removeTitle: 'Delete this price alert?',
  removeBody: (what: string): ReactNode => `The alert at ${what} is deleted. Its alerts already fired stay in the day’s log.`,
  removeError: 'Could not delete the alert.',
  rearmError: 'Could not arm the alert again.',
}

export default words
