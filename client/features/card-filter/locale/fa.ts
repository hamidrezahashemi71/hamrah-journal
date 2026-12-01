import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** The day's filter (FIELD-1D) — `FARSI_COPY_REVIEW.md` §71, **PROPOSED**. «فیلتر» and «پاک کردن فیلتر» are his words. */
const fa: Words<typeof en> = {
  button: 'فیلتر',
  count: (shown: number, total: number): string => `${String(shown)} از ${String(total)}`,
  hint: 'فقط بعضی از کارت‌های این روز نشان داده شود. مرور روز، خروجی و همگام‌سازی همچنان همهٔ کارت‌ها را می‌بینند.',
  kinds: 'نوع کارت',
  openPlans: 'پلن‌های فعال', // UX-11 item 9 — his words; §143, APPROVED 2026-11-22
  only: (name: string): string => `فقط ${name}`, // UX-11 item 10 — §143, APPROVED 2026-11-22
  tags: 'برچسب',
  tagsPress: (count: number): string => `برچسب (${String(count)})`, // UX-12 item 9 — §153, APPROVED 2026-12-01
  untagged: 'بدون برچسب',
  starred: 'ستاره‌دار',
  clear: 'پاک کردن فیلتر',
  lineLead: 'فیلتر:', // UX-12 item 9 — §153, APPROVED 2026-12-01
  kept: 'با فیلتر جور نیست — چون الان تغییرش دادید',
}

export default fa
