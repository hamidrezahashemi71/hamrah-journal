import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §81 — PROPOSED, for the owner's ruling (GREEN-3). «پایان روز» and «پایان روز، تصمیم است نه اتفاق»
 * are his review's words (JOURNAL_REVIEW §1 rule 4).
 */
const fa: Words<typeof en> = {
  end: 'پایان روز',
  stopHint: 'اول می‌پرسد', // §156 row 22, APPROVED 2026-12-02
  consequences: { // §156 rows 23–27, APPROVED 2026-12-02
    orders: (n: string): string => `ژورنال ${n} سفارش معلق خودش را در چند ثانیه از متاتریدر برمی‌دارد.`,
    none: 'ژورنال اکنون سفارش معلقی در متاتریدر ندارد.',
    untouched: 'پوزیشن‌های باز و سفارش‌هایی که خودتان گذاشته‌اید دست نمی‌خورند.',
    sends: 'تا پایان روز معاملاتی هیچ پلنی فرستاده نمی‌شود.',
    final: 'این کار امروز برگشت ندارد.',
    paused: 'مکث هم با آن تمام می‌شود.',
  },
  stop: { // §187, APPROVED (2026-12-27); «معاملهٔ زیان‌ده» is his word
    reached: (losses: readonly string[]): ReactNode => sentence('توقف روز: ', ltr(String(losses.length)), ' معاملهٔ زیان‌ده (', ...losses.flatMap((loss, at) => (at === 0 ? [ltr(loss)] : ['، ', ltr(loss)])), ')'),
    ask: 'پایان روز؟',
  },
  title: 'پایان روز',
  intro: 'پایان روز، تصمیم است نه اتفاق. چرا؟',
  reason: 'چرا',
  reasons: {
    TWO_TRADES: 'دو معامله',
    MOOD_GATE: 'قانون حال',
    TIME: 'ساعت',
    MISSED_URGE: 'حس جبرانِ پلیِ از دست‌رفته', // §124 Q1, APPROVED 2026-11-20
    BUDGET: 'بودجه',
    MANUAL: 'تصمیم خودم',
  },
  note: 'یک خط (اختیاری)',
  save: 'پایان روز',
  ended: (reason: string): string => `روز تمام شد — ${reason}`,
  review: (reason: string, time: string): string => `روز را ساعت ${time} تمام کرد — ${reason}`,
  notEnded: 'با «پایان روز» تمام نشد',
}

export default fa
