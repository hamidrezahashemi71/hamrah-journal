import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/** The warning before an initial balance is changed (D-357 (1), 23B-5) — `FARSI_COPY_REVIEW.md` §34, **PROPOSED**. */
const words = {
  title: 'Before you change the initial balance',
  cards: (hashtag: string): ReactNode => sentence('These ', ltr(hashtag), ' cards are before your first trade:'),
  card: (when: string, amount: string, ticket: string): ReactNode => sentence(ltr(when), ' — ', ltr(amount), ' (', ltr(ticket), ')'),
  sum: (sum: string, initial: string): ReactNode => sentence('Together they are ', ltr(sum), '; the new initial balance is ', ltr(initial), '.'),
  twice: 'They add up to the new initial balance exactly — so that money would count twice: once in the initial balance and once in these cards. Delete the cards, or keep the initial balance as it was.',
  save: 'Save anyway',
  back: 'Back to the form',
}

export default words
