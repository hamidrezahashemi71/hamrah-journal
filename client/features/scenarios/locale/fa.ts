import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §56 — **PROPOSED, 2026-10-13 (PLAN-1)**: the rows of the plan the owner approved that day are
 * as written there and still his to correct; `none`, `analysisKept`, `drawnFrom` and `drawnFromAnother` were not in
 * that plan and are asked in §56. Reused: «پلن», «تحلیل» (the kind names), «سفارش», «متاتریدر». A scenario's own name
 * stays as he typed it.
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
  notTaken: 'گرفته نشد — سناریوی دیگر اجرا شد.',
  deleteOrderReminder: 'اگر سفارش آن هنوز در متاتریدر هست، همان‌جا حذفش کنید. این برنامه به سفارش‌ها دست نمی‌زند.',
} satisfies Words<typeof en>

export default fa
