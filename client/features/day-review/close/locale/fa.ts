import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §81 — «ستاپ‌های از دست‌رفته: ۲ — ۱ به هدف، ۱ نامعلوم», «خروج طبق قانون», «خروج احساسی» are the brief's. */
const fa: Words<typeof en> = {
  missed: 'پلی‌های از دست‌رفته', // §124 Q1, APPROVED 2026-11-20: «پلی» everywhere
  missedLine: (n: number, parts: readonly string[]): ReactNode => sentence(ltr(String(n)), parts.length === 0 ? '' : ` — ${parts.join('، ')}`),
  missedPart: {
    target: (n: number): string => `${String(n)} به هدف`,
    stop: (n: number): string => `${String(n)} به استاپ`,
    neither: (n: number): string => `${String(n)} هیچ‌کدام`,
    ambiguous: (n: number): string => `${String(n)} نامعلوم`,
    unread: (n: number): string => `${String(n)} خوانده نشده`,
  },
  exits: 'خروج‌ها',
  byRule: 'خروج طبق قانون ',
  emotional: 'خروج احساسی ',
  noExit: 'بدون نتیجه',
  dayEnd: 'پایان روز',
}

export default fa
