import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/** v9's three rows of the review (GREEN-3) — `FARSI_COPY_REVIEW.md` §81. */
const en = {
  missed: 'Missed setups',
  /** «2 — 1 to target, 1 unknown»: the count, then each verdict that occurred. */
  missedLine: (n: number, parts: readonly string[]): ReactNode => sentence(ltr(String(n)), parts.length === 0 ? '' : ` — ${parts.join(', ')}`),
  missedPart: {
    target: (n: number): string => `${String(n)} to target`,
    stop: (n: number): string => `${String(n)} to stop`,
    neither: (n: number): string => `${String(n)} neither`,
    ambiguous: (n: number): string => `${String(n)} unknown`,
    unread: (n: number): string => `${String(n)} not read`,
  },
  exits: 'Exits',
  /** The brief's two sums, out of the day's results. */
  byRule: 'by rule ',
  emotional: 'emotional ',
  noExit: 'no result',
  dayEnd: 'Day end',
}

export default en
