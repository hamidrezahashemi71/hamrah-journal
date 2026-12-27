import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../../../app/locale/isolate.ts'

/** `FARSI_COPY_REVIEW.md` §189 B (SCAN-2, D-1267). */
const en = {
  from: 'These figures came from the chat’s block — check each one before you save.',
  age: {
    fresh: (minutes: string): ReactNode => sentence('Built from a market read ', ltr(minutes), ' min ago.'),
    stale: (minutes: string, limit: string): ReactNode => sentence(
      'Built from a market read ', ltr(minutes), ' min ago — older than ', ltr(limit), ' min. Check the price against the market before you save.',
    ),
    unknown: 'The read’s age is not known.',
  },
  lots: {
    line: (block: string, journal: string, which: string): ReactNode => sentence('Block ', ltr(block), ' · journal ', ltr(journal), ' · applied: ', which),
    applied: { BLOCK: 'the block’s', JOURNAL: 'the journal’s (lower)', HIS: 'yours', NONE: 'none' },
    oneTarget: (target: string): ReactNode => sentence('Too small for two halves — one target (', ltr(target), ' not used)'),
  },
  expiryMoved: 'The block’s expiry was for the broker’s day before — write a new time, or empty it.',
}

export default en
