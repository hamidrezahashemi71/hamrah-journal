import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §81 — PROPOSED, for the owner's ruling (GREEN-3). «از دست رفت» and «نامعلوم» are his brief's. */
const fa: Words<typeof en> = {
  mark: 'از دست رفت',
  missed: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' از دست رفت.'),
  verdict: {
    TARGET: 'به هدف می‌رسید',
    STOP: 'به استاپ می‌خورد',
    NEITHER: 'هیچ‌کدام — تا پایان روز پر نشد یا به سطحی نرسید',
    AMBIGUOUS: 'نامعلوم — هر دو در یک کندل',
  },
  unread: 'هنوز خوانده نشده',
  undo: 'برگرداندن',
}

export default fa
