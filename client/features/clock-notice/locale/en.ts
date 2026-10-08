import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/** The one-time notice that the broker's clock moved (day 23B-4) — `FARSI_COPY_REVIEW.md` §35, **PROPOSED**. */
const words = {
  moved: (from: string, to: string, day: string): ReactNode =>
    sentence('MetaTrader’s clock moved from ', ltr(from), ' to ', ltr(to), ' (broker ', ltr(day), '). Each deal is placed by the clock of its own date; cards already written keep their time.'),
  dismiss: 'Got it',
}

export default words
