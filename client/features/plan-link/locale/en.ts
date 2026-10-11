import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * A recorded trade's plan, named afterwards (5L-B-fix) — `FARSI_COPY_REVIEW.md` §45, **APPROVED 2026-10-11** in the
 * session's dialog. `label` is the day sync's own name for the column (§29).
 */
const words = {
  propose: (hashtag: string, time: string): ReactNode => sentence('Link to your ', ltr(hashtag), ' of ', ltr(time)),
  label: 'The plan it came from',
  link: 'Link',
  hint: 'Once linked, this cannot be changed.',
  linked: (hashtag: string, time: string): ReactNode => sentence('From your ', ltr(hashtag), ' of ', ltr(time)),
}

export default words
