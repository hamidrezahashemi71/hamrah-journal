import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §102 — approved with the SIG-A plan (2026-10-31). Figures are Latin (UX rule 5). */
const words: Words<typeof en> = {
  title: 'سیگنال‌های امروز (سایه)',
  close: 'جمع کردن سیگنال‌های امروز',
  rail: 'سیگنال‌ها',
  empty: 'امروز هنوز سیگنالی نیست — بازهٔ آشکارساز 10:30 تا 15:10 ساعت بروکر',
  oldConnector: 'برای سیگنال‌ها اتصال متاتریدر یک بار دوباره راه‌اندازی شود',
  side: { LONG: 'خرید', SHORT: 'فروش' },
  context: { WITH: 'با ترند', RANGE: 'رنج', NONE: 'ساختار تعیین نشده' },
  news: 'خبر ±15',
  newsUnknown: 'خبر نامعلوم',
  levels: (e1: string, sl: string, tp: string): string => `E1 ${e1} · SL ${sl} · TP ${tp}`,
  brokerTime: (time: string): string => `کندل سیگنال ${time} ساعت بروکر`,
  // §139 (UX-11 item 29), APPROVED 2026-11-20 (Q2: «از سیگنال سایهٔ …», as written).
  plan: {
    make: 'ساخت پلن',
    made: 'پلن ساخته شد',
    reading: 'در حال خواندن…',
    failed: 'پلن باز نشد — تنظیمات حساب خوانده نشد.',
    from: (time: string, brokerTime: string, structure: string): string => `از سیگنال سایهٔ ${time} (کندل سیگنال ${brokerTime} ساعت بروکر) — ساختار: ${structure}`,
    structure: { UP: 'صعودی', DOWN: 'نزولی', RANGE: 'رنج', NONE: 'تعیین نشده' },
  },
}

export default words
