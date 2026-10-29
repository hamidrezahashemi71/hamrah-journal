import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` §8 (D-162), and `risk` in §14. The strip's words left with it (UX-6A item 3, D-811). */
const fa = {
  risk: {
    withThisPlan: (count: number, pct: string): ReactNode =>
      sentence('با ', ltr(String(count)), ' پلن باز شما، این پلن ریسک کل را به ', ltr(pct), ' می‌رساند.'),
  },
} satisfies Words<typeof en>

export default fa
