import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner on 2026-09-17 (`FARSI_COPY_REVIEW.md` §17, D-218) — the review's vocabulary (بازگردانی, as the backup
 * rows say it) and R1's tone. A hashtag, a clock time and a count are isolated, so the sentence runs right to left.
 */
const fa = {
  strip: {
    deleted: (hashtag: string, time: string): ReactNode => sentence(ltr(hashtag), ' ساعت ', ltr(time), ' حذف شد.'),
    restore: 'بازگردانی',
    restoring: 'در حال بازگردانی…',
    dismiss: 'بستن',
    error: 'کارت بازگردانی نشد.',
  },
  day: {
    count: (count: number): ReactNode => sentence(ltr(String(count)), ' کارت حذف‌شده'),
    list: 'کارت‌های حذف‌شدهٔ این روز',
    marker: 'حذف‌شده',
    restore: 'بازگردانی',
  },
} satisfies Words<typeof en>

export default fa
