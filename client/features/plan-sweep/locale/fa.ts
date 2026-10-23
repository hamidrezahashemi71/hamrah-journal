import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §82 — APPROVED with the EXEC-1 plan (2026-10-23); Q2, the reworded «نگه دار», is still his. «پلن‌های باز دیروز»، «کنار گذاشتن»، «از
 * دست رفت»، «نگه دار» and «خودکار کنار گذاشته شد — تنظیمات» are his brief's. «نگه دار» is worded so it does not promise a
 * send: a plan older than today is never sendable (S1) — scope-warden's condition 11, for his ruling.
 */
const fa: Words<typeof en> = {
  title: 'پلن‌های باز دیروز',
  intro: 'پلن مال روز خودش است. پیش از شروع امروز تکلیف هر کدام را روشن کنید — هیچ‌کدام امروز به متاتریدر فرستاده نمی‌شود.',
  chip: (n: number) => `${String(n)} پلن دیروز`,
  choices: { WITHDRAWN: 'کنار گذاشتن', MISSED: 'از دست رفت', KEPT: 'نگه دار (فقط امروز — بدون ارسال)' },
  choiceLabel: 'چه شد',
  save: 'ثبت',
  later: 'بعداً',
  side: { LONG: 'خرید', SHORT: 'فروش' },
  levels: (entry: string, stop: string, target: string) => `ورود ${entry} · حد ضرر ${stop} · حد سود ${target}`,
  unknown: 'نامعلوم',
  day: (day: string) => `از ${day}`,
  auto: { WITHDRAWN: 'خودکار کنار گذاشته شد — تنظیمات', MISSED: 'خودکار از دست رفته ثبت شد — تنظیمات' },
}

export default fa
