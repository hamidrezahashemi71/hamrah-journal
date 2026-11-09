import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §63 — PROPOSED, awaiting the owner's ruling. «کانتکست» became «ساختار» by his SMB7 ruling 5a — §114 PROPOSED. */
const words: Words<typeof en> = {
  title: 'ساختار روز',
  context: { UP: 'صعودی', DOWN: 'نزولی', RANGE: 'رنج' },
  unset: 'تعیین نشده',
  note: 'چرا؟ (اختیاری)',
  set: 'ثبت',
  cancel: 'انصراف',
  pastDay: 'فقط ساختار روز جاری را می‌توان تعیین کرد.',
  noClock: 'هنوز نه: ساعت بروکر برای این حساب سنجیده نشده است. اول یک روز را با متاتریدر همگام کنید.',
  saveError: 'ذخیره نشد — دوباره امتحان کنید.',
  // §102 (SIG-A, D-855) — approved with the plan, 2026-10-31.
  proposal: {
    lead: 'پیشنهاد:',
    labels: { UP: 'ترند صعودی', DOWN: 'ترند نزولی', RANGE: 'رنج' },
    unknown: 'نامعلوم (کمتر از 60 میلهٔ M5)',
    accept: 'پذیرفتن',
    figures: (symbol: string, ratio: string, move: string): string => `(${symbol} · ${ratio} · ${move} ATR)`,
  },
  suggestion: {
    bucket: { RANGE: 'رنج', AGAINST: 'خلاف ساختار' },
    offer: (bucket: string, weight: string, n: string): string => `پیشنهاد از آمار برای ${bucket}: ${weight} (n=${n})`,
  },
  weight: {
    baseRisk: 'ریسک پایه',
    weightedRisk: 'ریسک وزنی',
    grade: 'درجه',
    news: 'خبر',
    drawdown: 'افت سرمایه',
    total: 'وزن',
    alignment: { WITH: 'هم‌جهت با ساختار', RANGE: 'روز رنج', AGAINST: 'خلاف ساختار', UNSET: 'ساختار تعیین نشده' },
    newsNone: 'خبری نزدیک نیست',
    newsEvent: (currencies: string): string => `خبر پراهمیت ${currencies} تا 30 دقیقه`,
    newsUnknown: 'نامعلوم — تقویم خوانده نشده',
    drawdownOff: 'در افت سرمایه نیست',
    drawdownOn: 'در افت سرمایه (قانون 15c)',
    drawdownInside: 'در سقف هر معامله اعمال شده',
    drawdownUnknown: 'نامعلوم — نگهبان نمی‌خواند',
    gradeNone: 'بدون درجه',
    unsetReminder: 'ساختار روز تعیین نشده — وزن 1.00.',
    unknownWeights: 'وزن‌ها خوانده نشد — تا خوانده نشوند حجمی داده نمی‌شود.',
  },
}

export default words
