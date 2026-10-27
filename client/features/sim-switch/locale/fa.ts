import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §86 — **PROPOSED, for the owner's ruling** (SIM-3). «کار | شبیه‌ساز» is the brief's; the rest
 * is his to correct.
 */
const fa: Words<typeof en> = {
  switchLabel: 'کدام ژورنال',
  work: 'کار',
  sim: 'شبیه‌ساز',
  title: 'شبیه‌ساز',
  frameTitle: 'ژورنال شبیه‌ساز',
  settings: 'تنظیمات',
  starting: 'در حال راه‌اندازی شبیه‌ساز…',
  stopped: 'شبیه‌ساز خاموش است.',
  start: 'روشن کردن',
  refused: 'شبیه‌ساز راه نیفتاد:',
  retry: 'دوباره',
  unreachable: 'سرور ژورنال جواب نداد.',
  form: {
    title: 'تنظیمات شبیه‌ساز',
    bars: 'فایل کندل‌ها (خروجی M1 متاتریدر)',
    pick: 'انتخاب فایل…',
    barsMissing: 'در این مسیر فایلی نیست.',
    offset: 'ساعت بروکر',
    winter: 'UTC+2 — زمستان',
    summer: 'UTC+3 — تابستان',
    other: (minutes: string): string => `${minutes} دقیقه از UTC`,
    dst: 'ساعت FeneFX در آخرین یکشنبهٔ اکتبر از UTC+3 به UTC+2 می‌رود. ساعتِ روزی را که بازی می‌کنید انتخاب کنید.',
    account: 'حساب تمرینی در اولین راه‌اندازی خودکار ساخته می‌شود.',
    save: 'ذخیره',
    saved: 'ذخیره شد. شبیه‌سازِ روشن با آن دوباره راه می‌افتد.',
    close: 'بستن',
  },
}

export default fa
