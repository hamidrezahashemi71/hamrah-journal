import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * «دیده‌بانی», «کامل», «ناقص», «نبود» are his own words — WATCH-1's brief (2026-11-10), `FARSI_COPY_REVIEW.md` §117,
 * **APPROVED by the brief**. Nothing else on the line is a word.
 */
const words: Words<typeof en> = {
  line: (span: string | null, verdict: string): ReactNode => (span === null ? `دیده‌بانی: ${verdict}` : sentence('دیده‌بانی: ', ltr(span), ` · ${verdict}`)),
  verdict: { FULL: 'کامل', PARTIAL: 'ناقص', NONE: 'نبود' },
}

export default words
