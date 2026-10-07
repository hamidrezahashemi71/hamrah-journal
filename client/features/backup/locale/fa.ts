import { createElement, type ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type { JournalCounts } from '../api.ts'
import type en from './en.ts'

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §11 (D-162). No plural after a number, and nothing at all is
 * `هیچ …ی`. The day and the clock are isolated one at a time, so the Farsi word between them keeps its place.
 */
function describe(count: number, noun: string): string {
  if (count === 0) return `هیچ ${noun}ی`
  return `${String(count)} ${noun}`
}

const list = (counts: JournalCounts): string =>
  `${describe(counts.accounts, 'حساب')}، ${describe(counts.cards, 'کارت')}، ${describe(counts.images, 'اسکرین‌شات')}`

const fa = {
  title: 'پشتیبان',
  now: 'پشتیبان‌گیری',
  saving: 'در حال پشتیبان‌گیری…',
  restore: 'بازگردانی',
  checking: 'در حال بررسی پشتیبان…',
  none: 'هنوز پشتیبانی گرفته نشده.',
  takenAt: (day: string, clock: string): ReactNode => sentence(ltr(day), ' ساعت ', ltr(clock)),
  last: (at: ReactNode, counts: JournalCounts): ReactNode => sentence('آخرین پشتیبان: ', at, ` — ${list(counts)}.`),
  note: (backups: ReactNode, data: ReactNode): ReactNode =>
    sentence(
      'پشتیبان‌ها در ',
      backups,
      ' نگهداری می‌شوند. این از شما در برابر اشتباه در برنامه محافظت می‌کند، نه در برابر از دست رفتن دیسک — برای آن، کل پوشهٔ ',
      data,
      ' را جای دیگری کپی کنید.',
    ),
  // 14d — approved by the owner, FARSI_COPY_REVIEW.md §11.
  daily: (at: ReactNode, kept: number): ReactNode =>
    sentence('پشتیبان خودکار با اولین تغییرِ هر روز — آخرین: ', at, `. ${String(kept)} نسخهٔ آخر می‌مانند.`),
  dailyNone: (kept: number): string =>
    `پشتیبان خودکار با اولین تغییرِ هر روز — هنوز گرفته نشده. ${String(kept)} نسخهٔ آخر می‌مانند.`,
  dailyFailed: (at: ReactNode): ReactNode =>
    sentence('پشتیبان خودکارِ ', at, ' کامل نشد. نوشته‌های شما ذخیره شده‌اند؛ برای تلاش دوباره «پشتیبان‌گیری» را بزنید.'),
  list: 'پشتیبان‌های قابل بازگردانی',
  automatic: 'خودکار',
  manual: 'دستی',
  damaged: 'قابل خواندن نیست',
  saved: (counts: JournalCounts): string =>
    `${describe(counts.accounts, 'حساب')}، ${describe(counts.cards, 'کارت')} و ${describe(counts.images, 'اسکرین‌شات')} ذخیره شد.`,
  /** 21C — `FARSI_COPY_REVIEW.md` §26, **proposed, awaiting the owner's ruling**. */
  unchanged: (at: ReactNode): ReactNode =>
    sentence('از پشتیبانِ ', at, ' چیزی تغییر نکرده — نسخهٔ تازه‌ای لازم نبود.'),
  writeError: 'پشتیبان نوشته نشد.',
  checkError: 'بررسی پشتیبان ممکن نشد:',
  restoreDialog: {
    title: (at: ReactNode): ReactNode => sentence('پشتیبان ', at, ' بازگردانی شود؟'),
    replaces: (): ReactNode => sentence('این کار ', createElement('strong', null, 'همه‌چیزِ'), ' ژورنال را جایگزین می‌کند.'),
    deletedNow: 'الان حذف می‌شود',
    putBack: 'برمی‌گردد',
    counts: (counts: JournalCounts): string => list(counts),
    note: (path: ReactNode): ReactNode => sentence('پیش از آن، یک نسخه از ژورنالِ فعلی در ', path, ' ذخیره می‌شود.'),
    confirm: 'جایگزینی ژورنال',
    restoring: 'در حال بازگردانی…',
    error: 'پشتیبان بازگردانی نشد.',
  },
  // `FARSI_COPY_REVIEW.md` §19, approved by the owner on 2026-09-17 (14g §6).
  storage: (size: string, deleted: number): ReactNode =>
    sentence(
      'پوشهٔ ', ltr('data'), ' حدود ', ltr(size), ' است؛ ',
      deleted === 0 ? 'هیچ کارت حذف‌شده‌ای نگهداری نمی‌شود.' : sentence(ltr(String(deleted)), ' کارت حذف‌شده نگهداری می‌شوند.'),
    ),
} satisfies Words<typeof en>

export default fa
