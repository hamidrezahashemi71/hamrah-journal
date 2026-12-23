import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §63 — PROPOSED, awaiting the owner's ruling. «کانتکست» became «ساختار» by his SMB7 ruling 5a — §114 APPROVED 2026-11-20. */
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
  // §180 (DAY-SYMBOLS-1, D-1218) — PROPOSED, 2026-12-24.
  rowName: (symbol: string): string => `ساختار روز ${symbol}`,
  everySymbol: 'همهٔ نمادها',
  notDefined: 'این نماد روی این حساب تعریف نشده است.',
  // §102 (SIG-A, D-855) — approved with the plan, 2026-10-31.
  proposal: {
    lead: 'پیشنهاد:',
    labels: { UP: 'ترند صعودی', DOWN: 'ترند نزولی', RANGE: 'رنج' },
    unknown: 'نامعلوم (کمتر از 60 کندل M5)',
    accept: 'پذیرفتن',
    figures: (symbol: string, ratio: string, move: string): string => `(${symbol} · ${ratio} · ${move} ATR)`,
  },
  // §131 (UX-10B item 8, D-1019) — APPROVED 2026-11-20 (Q2 «کندل» in every place, Q3 «از بررسی دوباره»). «وصف جلسه تا اینجا، نه پیش‌بینی» is his; «کندل‌های متاتریدر خوانده نشد.» §105's.
  recheck: {
    action: 'بررسی دوبارهٔ ساختار',
    measuring: 'در حال سنجش 102 کندل بستهٔ آخر M5…',
    lead: (bars: number, through: string | null): string => (through === null ? `بررسی دوباره (${String(bars)} کندل بستهٔ M5):` : `بررسی دوباره (${String(bars)} کندل بستهٔ M5، تا ${through} بروکر):`),
    caveat: 'وصف جلسه تا اینجا، نه پیش‌بینی',
    close: 'بستن',
    changed: 'کندل تازه‌ای بسته شد و نتیجه عوض شد — این نتیجهٔ تازه است.',
    callChanged: 'ساختار روز در این فاصله عوض شد — چیزی پذیرفته نشد.',
    history: 'از بررسی دوباره',
    reason: {
      SIM: 'در شبیه‌ساز در دسترس نیست.',
      NOT_WATCHED: 'نگهبان این حساب را نمی‌پاید.',
      NOT_TODAY: 'فقط روز جاری را می‌توان دوباره بررسی کرد.',
      NO_CLOCK: 'ساعت بروکر برای این حساب هنوز سنجیده نشده است.',
      NO_PROPOSAL: 'پیشنهاد 09:30 هنوز ثبت نشده است.',
      NO_SYMBOL: 'نماد پیشنهاد روی این حساب تعریف نشده است.',
      NO_BARS: 'کندل‌های متاتریدر خوانده نشد.',
      OLD_CONNECTOR: 'نسخهٔ کانکتور برای خواندن این کندل‌ها قدیمی است.',
    },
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
