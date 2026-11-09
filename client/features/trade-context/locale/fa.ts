import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §114 — PROPOSED, awaiting the owner's ruling. The five questions are his (Holden's, in his Farsi), Q1, Q2 and Q5
 * reworded by his R2 so «بله» is the healthy side; «بله» / «خیر» / «نمی‌دانم» are the brief's. «کانتکست» is said here
 * and nowhere else since the rename (D-934, `shared/structure-rename.test.ts`): it names these five, a part of «ساختار».
 */
const words: Words<typeof en> = {
  offer: 'کانتکست این معامله — 5 سؤال',
  start: 'شروع',
  resume: 'ادامه',
  skip: 'رد کردن',
  progress: (n: number, of: number): string => `سؤال ${String(n)} از ${String(of)}`,
  questions: {
    fresh_move: { ask: 'روز دومِ یک حرکت با محرک تازه است — نه روز هفتمِ یک رالی کش‌آمده؟', short: 'حرکت تازه' },
    volume: { ask: 'حجم معاملات در حال باز شدن است؟', short: 'حجم' },
    institutions: { ask: 'حضور پول نهادی در حال بیشتر شدن است؟', short: 'پول نهادی' },
    catalyst: { ask: 'پرایس‌اکشن پشتوانهٔ یک محرک معنادار دارد؟', short: 'محرک' },
    strength: { ask: 'حرکت فعلی نشانهٔ قدرت دارد — نه خستگی؟', short: 'قدرت' },
  },
  answers: { YES: 'بله', NO: 'خیر', UNKNOWN: 'نمی‌دانم' },
  keys: (back: string): string => `1 بله · 2 خیر · 3 نمی‌دانم · ${back} قبلی · Esc بعداً`,
  saved: 'کانتکست ثبت شد.',
  skipped: 'کانتکست رد شد.',
  saveError: 'ذخیره نشد — پاسخ‌ها ماند؛ دوباره امتحان کنید.',
  already: 'قبلاً پاسخ داده شده — همان پاسخ‌های اول می‌ماند.',
  line: {
    label: 'کانتکست:',
    answer: { YES: 'بله', NO: 'خیر', UNKNOWN: 'نمی‌دانم', SKIPPED: 'رد شد' },
    allSkipped: 'کانتکست: رد شد',
  },
}

export default words
