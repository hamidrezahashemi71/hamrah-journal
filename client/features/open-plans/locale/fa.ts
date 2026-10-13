import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` §8 (D-162), and `risk` in §14. `groupedOnce` is §56, approved 2026-10-13 («جایگزین»). */
const fa = {
  heading: 'پلن‌های باز',
  empty: 'پلن بازی نیست. هر پلن تا وقتی معامله‌ای از آن ثبت نشود اینجا می‌ماند.',
  risk: {
    label: 'ریسک پلن‌های باز',
    boundary: 'فقط پلن‌هایی که حد ضرر و حجم دارند. معامله‌هایی که هنوز بسته نشده‌اند حساب نمی‌شوند.',
    groupedOnce: 'پلن‌های جایگزین یک بار و با بزرگ‌ترین ریسک حساب می‌شوند.',
    withThisPlan: (count: number, pct: string): ReactNode =>
      sentence('با ', ltr(String(count)), ' پلن باز شما، این پلن ریسک کل را به ', ltr(pct), ' می‌رساند.'),
  },
} satisfies Words<typeof en>

export default fa
