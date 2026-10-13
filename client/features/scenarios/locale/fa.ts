import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §56 — **APPROVED by the owner, 2026-10-13**, with his seven answers: «جایگزین» for an
 * either/or, «پر شد» wherever a plan's order filled (as §53's «پر نشد»), «سفارش معلق» for a pending order, «هیچ‌کدام»,
 * and «از تحلیل ساعت 14:20» with its «ساعت». Reused: «پلن», «تحلیل» (the kind names), «متاتریدر». A scenario's own
 * name stays as he typed it.
 */
const fa = {
  legend: 'سناریو',
  label: 'نام سناریو',
  alternativeTo: 'جایگزینِ پلن',
  none: 'هیچ‌کدام',
  analysis: 'از تحلیل',
  analysisKept: 'تحلیلی که قبلاً وصل شده',
  siblings: (names: ReactNode): ReactNode => sentence('جایگزین‌ها: ', names),
  drawnFrom: (time: string): ReactNode => sentence('از تحلیل ساعت ', ltr(time)),
  drawnFromAnother: 'از تحلیل یک روز دیگر',
  notTaken: 'گرفته نشد — سناریوی دیگر پر شد.',
  deleteOrderReminder: 'اگر سفارش معلق آن هنوز در متاتریدر هست، همان‌جا حذفش کنید. این برنامه به سفارش‌ها دست نمی‌زند.',
} satisfies Words<typeof en>

export default fa
