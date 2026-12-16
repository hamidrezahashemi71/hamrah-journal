import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'
import type { Why } from './en.ts'

/**
 * §111, APPROVED 2026-11-03. «درس‌ها» and «تبدیل به درس» are his (the brief), «درس جدید» the spec's, «N مانده» the day review's
 * counter (§59), «N از M» the filter's (§71, his words). A file's own keys and codes stay Latin inside a sentence,
 * isolated, as typed in the file. Figures Latin (UX rule 5).
 */
const fa: Words<typeof en> = {
  title: 'درس‌ها',
  newLesson: 'درس جدید',
  import: 'وارد کردن…',
  loadError: (why: string): string => `درس‌ها خوانده نشد: ${why}`,
  empty: 'هنوز درسی نیست. با «درس جدید» (N) یکی بنویسید، یا درس‌های پیشنهادی را بیاورید — به‌صورت پیش‌نویس می‌آیند تا مرورشان کنید.',
  seeds: (count: number): string => `درس‌های پیشنهادی (${String(count)})`,
  noneMatch: 'درسی با این فیلترها نیست.',
  lessonGone: 'آن درس دیگر در فهرست نیست.', // §175 row 2 — APPROVED by the owner (GATE 2's brief, 2026-12-16)
  shown: (shown: number, total: number): string => `${String(shown)} از ${String(total)}`,
  filters: {
    mentor: 'منتور',
    mentorChip: (name: string, count: number): string => `${name} · ${String(count)}`,
    search: 'جست‌وجو در درس‌ها',
    trigger: 'محرک',
    anyTrigger: 'همهٔ محرک‌ها',
    noTrigger: 'بدون محرک',
    // APPROVED 2026-11-23 — FARSI_COPY_REVIEW §147 (TAG-2).
    tag: 'برچسب',
    anyTag: 'همهٔ برچسب‌ها',
    noTag: 'بدون برچسب',
    status: 'وضعیت',
  },
  statuses: { ACTIVE: 'فعال', DRAFT: 'پیش‌نویس', ARCHIVED: 'بایگانی' },
  sourceKinds: { MENTOR: 'منتور', BOOK: 'کتاب', VIDEO: 'ویدیو', STUDY: 'مطالعه', OWN_JOURNAL: 'ژورنال خودم', CLAUDE: 'نوشتهٔ Claude' },
  polarities: { STRENGTH: 'نقطهٔ قوت', WEAKNESS: 'نقطهٔ ضعف' },
  row: {
    pinned: 'سنجاق‌شده',
    fromCard: 'از کارت',
    fromReview: (day: string): ReactNode => sentence('از مرور روز ', ltr(day)),
    activate: 'فعال کردن',
    archive: 'بایگانی',
    edit: 'ویرایش درس',
    tags: 'برچسب‌های این درس', // APPROVED 2026-11-23 — §147
  },
  form: {
    titleNew: 'درس جدید',
    titleEdit: 'ویرایش درس',
    titlePromote: 'تبدیل به درس',
    text: 'درس، به زبان خودتان',
    left: (count: number): ReactNode => sentence(ltr(String(count)), ' مانده'),
    detail: 'توضیح',
    mentor: 'منتور',
    sourceKind: 'نوع منبع',
    sourceRef: 'منبع',
    sourceRefHint: 'کتاب و فصل، ویدیو و دقیقه، فایل یا لینک',
    triggers: 'کِی به کار می‌آید',
    polarity: 'نقطهٔ قوت یا ضعف',
    polarityMissing: 'بگویید نقطهٔ قوت است یا ضعف.',
    status: 'وضعیت',
    pinned: 'سنجاق — در چرخش شروع روز',
    tags: 'برچسب‌ها', // APPROVED 2026-11-23 — §147
    fromCard: 'از کارت — منبعش می‌ماند.',
    fromReview: (day: string): ReactNode => sentence('از مرور روز ', ltr(day), ' — منبعش می‌ماند.'),
    save: 'ذخیره',
    saved: 'درس ذخیره شد',
    notSaved: (why: string): string => `درس ذخیره نشد: ${why}`,
  },
  status: {
    ACTIVE: 'درس فعال شد',
    ARCHIVED: 'درس بایگانی شد',
    DRAFT: 'درس به پیش‌نویس برگشت',
    notSaved: (why: string): string => `تغییر نکرد: ${why}`,
  },
  importDialog: {
    title: 'وارد کردن درس‌ها',
    seedsHint: 'از مشخصات و Jeff Holden (SMB). به‌صورت پیش‌نویس می‌آیند؛ درسی که در کتابخانه هست دوباره نمی‌آید.',
    pick: 'انتخاب فایل…',
    format: 'فایل markdown: هر درس یک خطِ «- »، و فیلدهایش با تورفتگی زیر آن.',
    imported: (imported: number, skipped: number): ReactNode =>
      sentence(ltr(String(imported)), ' درس به‌صورت پیش‌نویس وارد شد', ...(skipped > 0 ? [' · ', ltr(String(skipped)), ' تا از قبل در کتابخانه بود'] : [])),
    skippedIn: (file: string, lines: string): ReactNode => sentence('نیامد، چون هست — ', ltr(file), '، خط‌های ', ltr(lines)),
    refused: 'چیزی وارد نشد. این خط‌ها را درست کنید و دوباره وارد کنید:',
    at: (file: string, line: number): ReactNode => (line === 0 ? ltr(file) : sentence(ltr(file), '، خط ', ltr(String(line)))),
    errors: {
      UNKNOWN_TRIGGER: (why: Why): ReactNode => sentence('کد محرک ناشناخته ', ltr(why.value)),
      UNKNOWN_LINE: (why: Why): ReactNode => (why.key === '' ? sentence('خطی که نه درس است نه فیلد: ', ltr(why.value)) : sentence('فیلد ناشناخته ', ltr(why.key))),
      UNKNOWN_VALUE: (why: Why): ReactNode => sentence('مقدار ناشناخته برای ', ltr(why.key), ': ', ltr(why.value)),
      MISSING: (why: Why): ReactNode => sentence(ltr(why.key), ' ندارد'),
      TOO_LONG: (why: Why): ReactNode => sentence(ltr(why.key), ' ', ltr(why.value), ' نویسه است — بیش از اندازه'),
      FIELD_WITHOUT_LESSON: (why: Why): ReactNode => sentence(ltr(why.key), ' زیر هیچ درسی نیست'),
      NO_LESSONS: (): string => 'هیچ درسی در فایل نیست',
    },
    notRead: 'فایل خوانده نشد.',
    notImported: (why: string): string => `وارد نشد: ${why}`,
  },
  promote: 'تبدیل به درس',
}
export default fa
