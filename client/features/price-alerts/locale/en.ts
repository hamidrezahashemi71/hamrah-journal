import type { ReactNode } from 'react'

/** «هشدار قیمت» (5L-D part B) — `FARSI_COPY_REVIEW.md` §61, APPROVED 2026-10-14. Figures arrive formatted, Latin. */
const words = {
  open: 'Price alert',
  title: 'Price alert',
  symbol: 'Symbol',
  price: 'Price',
  priceHint: (decimals: string): string => `At this symbol’s own ${decimals} decimals, like MetaTrader shows it.`,
  priceError: 'Enter a price like 3358.40, at this symbol’s decimals.',
  direction: 'Alert me when the price',
  up: 'from below',
  down: 'from above',
  either: 'either way',
  /** Q3: the Bid/Ask rule moves to the tooltip of each choice. */
  rule: {
    up: 'When the Ask reaches this price or above (Ask ≥).',
    down: 'When the Bid reaches this price or below (Bid ≤).',
    either: 'Its side is taken from the price when it is set: below it, Ask ≥; above it, Bid ≤.',
  },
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
    /** FIELD-1A (D-575) — §68, **APPROVED 2026-10-18**. */
    'not-expirable': 'It is no longer active.',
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
  /** FIELD-1A (D-575) — §68, **APPROVED 2026-10-18**. */
  expire: 'Expire',
  expireError: 'Could not expire the alert.',
}

export default words
