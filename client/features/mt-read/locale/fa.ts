import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §161 — **APPROVED by the owner, 2026-12-04 18:35, every row as proposed** (GUARD-BOX-1 C5, BATCH 5 session 3; the plan's §6
 * rows 26–39, row 31 cut, rows 40–41 added).
 * «آخرین خواندن از متاتریدر» and «متاتریدر جواب نمی‌دهد» are his words; «پر شد» §150's, «بسته شد» and «خروج» §74's,
 * «حد ضرر» and «حد سود» the glossary's.
 * §163 rows 1–5 — «خواندن دوباره» — **APPROVED by the owner, 2026-12-04 23:18, every row as proposed** (GUARD-READ-1, D-1148);
 * «خواندن دوباره» is his word.
 */
const words: Words<typeof en> = {
  title: 'آخرین خواندن از متاتریدر',
  ago: (seconds: string): ReactNode => sentence(ltr(seconds), ' ثانیه پیش'),
  agoMin: (minutes: string): ReactNode => sentence(ltr(minutes), ' دقیقه پیش'),
  stale: 'به‌روز نیست',
  silent: 'متاتریدر جواب نمی‌دهد',
  lastAnswer: (time: string): ReactNode => sentence('آخرین پاسخ ', ltr(time)),
  lastChange: (time: string, number: string, what: string): ReactNode => sentence('آخرین تغییر ', ltr(time), ' · ', ltr(number), ' ', what),
  what: { fill: 'پر شد', partial: 'بخشی بسته شد', closed: 'بسته شد', exit: 'خروج', sl: 'حد ضرر جابه‌جا شد', tp: 'حد سود جابه‌جا شد' },
  noChange: 'امروز تغییری نبوده',
  lastChangeHint: 'پر شدن، بستن و جابه‌جایی حد ضرر یا حد سودِ امروز',
  again: {
    press: 'خواندن دوباره',
    hint: 'همین حالا همه‌چیز را دوباره از متاتریدر می‌خواند — پوزیشن‌ها، سفارش‌ها و معامله‌های امروز',
    reading: 'در حال خواندن…',
    read: (time: string): ReactNode => sentence('خوانده شد ', ltr(time)),
    notRead: 'هنوز خوانده نشد',
  },
}

export default words
