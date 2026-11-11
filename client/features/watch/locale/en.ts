import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * The line under the day's date (WATCH-1, D-955) — `FARSI_COPY_REVIEW.md` §117. The span is the broker's clock, isolated
 * left to right so «09:31–15:10» reads as a clock range on a right-to-left page.
 */
const en = {
  /** «دیده‌بانی: 09:31–15:10 · کامل», or «دیده‌بانی: نبود» with no read to name. */
  line: (span: string | null, verdict: string): ReactNode => (span === null ? `Watch: ${verdict}` : sentence('Watch: ', ltr(span), ` · ${verdict}`)),
  verdict: { FULL: 'full', PARTIAL: 'partial', NONE: 'none' },
}

export default en
