import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §169 — **APPROVED by the owner, 2026-12-07, every row as proposed** (SEARCH-1 commit 3, D-1177; plan §7). Copied, not
 * imported (no cross-feature edge for a word), from what is already approved: «درس‌ها», «مرور روز», «فهرست انتظار»,
 * «پلی‌ها» (§124), «کنارگذاشته», «پیش‌نویس», «بایگانی», «روز بازی» (SIM-3d).
 */
const fa = {
  open: 'جست‌وجو',
  title: (account: string): string => `جست‌وجو · ${account}`,
  field: 'کلمه، #برچسب یا شناسه',
  keys: '↑↓ جابه‌جایی · Enter باز کردن · Esc بازگشت',
  tooShort: 'دست‌کم 2 حرف بنویسید.',
  count: (n: number): string => `${String(n)} نتیجه`,
  none: (query: ReactNode): ReactNode => sentence('برای «', query, '» چیزی پیدا نشد. کلمه‌های کمتر یا املای دیگری را امتحان کنید.'),
  group: { lesson: 'درس‌ها', review: 'مرور روز', wait: 'فهرست انتظار', play: 'پلی‌ها' },
  capped: (shown: number, total: number): string => `${String(shown)} تای اول از ${String(total)} — با یک کلمهٔ دیگر محدودترش کنید.`,
  retired: 'کنارگذاشته',
  states: { DRAFT: 'پیش‌نویس', ARCHIVED: 'بایگانی' },
  noAccount: 'اول یک حساب را انتخاب کنید — جست‌وجو کارت‌های یک حساب را می‌خواند.',
  failed: (reason: string): string => `جست‌وجو انجام نشد: ${reason}`,
  veiled: 'در شبیه‌ساز با تاریخ‌های پنهان، فقط روزِ بازی جست‌وجو می‌شود.',
  results: 'نتیجه‌ها',
  playedDay: 'روز بازی',
} satisfies Words<typeof en>

export default fa
