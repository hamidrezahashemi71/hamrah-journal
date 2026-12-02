import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/** «سنجاق» — up to two cards at the top of their day (DAY-PIN-1, D-1118) — `FARSI_COPY_REVIEW.md` §155, APPROVED (2026-12-02). */
const words = {
  /** The press beside ★: its name says what it does. */
  tack: 'Tack to the top of the day',
  untack: 'Remove the tack',
  /** The day's top, by name. */
  tacked: 'Tacked',
  /** A top row's press, in its tooltip — the row's own text names the card. */
  goTo: 'Go to the card',
  /** A third card refused: the two that hold the day's places, each as the attach list names a card. */
  full: (first: ReactNode, second: ReactNode): ReactNode =>
    sentence('Only two cards a day can be tacked — remove one tack first: ', first, ' and ', second),
  /** A card back from the bin that could not take its place again. */
  notBack: 'The card is back, but not its tack — two other cards of this day are tacked.',
  saveError: 'The tack was not saved',
}

export default words
