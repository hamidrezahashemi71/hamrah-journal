import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** The day's filter (FIELD-1D) — `FARSI_COPY_REVIEW.md` §71, **PROPOSED**. «فیلتر» and «پاک کردن فیلتر» are his words. */
const fa: Words<typeof en> = {
  button: 'فیلتر',
  count: (shown: number, total: number): string => `${String(shown)} از ${String(total)}`,
  hint: 'فقط بعضی از کارت‌های این روز نشان داده شود. مرور روز، خروجی و همگام‌سازی همچنان همهٔ کارت‌ها را می‌بینند.',
  kinds: 'نوع کارت',
  tags: 'برچسب',
  untagged: 'بدون برچسب',
  starred: 'ستاره‌دار',
  clear: 'پاک کردن فیلتر',
  kept: 'با فیلتر جور نیست — چون همین حالا تغییرش دادید نشان داده می‌شود.',
}

export default fa
