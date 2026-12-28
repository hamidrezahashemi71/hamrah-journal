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
  /** `FARSI_COPY_REVIEW.md` §190 (D-1271) — APPROVED 2026-12-28: the expiry passed while the form stood open, and the two refusals of a plan file's save. */
  expiryPassed: 'The block’s expiry has passed. The plan can still be saved — write a new time before you send it.',
  fileTaken: 'A plan of this file is already saved, so nothing more was saved — look for its card on the day’s page.',
  fileGone: 'This plan file is no longer ready on this account — nothing was saved.',
}

export default en
