import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §94 — **PROPOSED** (UX-6A). His words (2026-10-29): «وضعیت روز», «فردا: بله / در خطر / نه»,
 * «در N دقیقه»; the rest this session's. The context's own names are §-approved and read from `day-context`. Figures Latin.
 */
const fa: Words<typeof en> = {
  title: 'وضعیت روز',
  contextUnset: 'کانتکست —',
  tomorrow: { yes: 'فردا: بله', at_risk: 'فردا: در خطر', no: 'فردا: نه', unknown: 'فردا: ؟', none: 'فردا: —' },
  news: {
    ahead: (minutes: number): ReactNode => sentence('خبر در ', ltr(String(minutes)), ' دقیقه'),
    window: 'خبر: در پنجره',
    none: 'خبری نیست',
    unknown: 'خبر: ؟',
  },
}

export default fa
