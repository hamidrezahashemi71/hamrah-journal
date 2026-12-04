import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §102 — approved with the SIG-A plan (2026-10-31). Figures are Latin (UX rule 5). */
const words: Words<typeof en> = {
  title: 'سیگنال‌های امروز (سایه)',
  close: 'جمع کردن سیگنال‌های امروز',
  rail: 'سیگنال‌ها',
  empty: 'امروز هنوز سیگنالی نیست — بازهٔ آشکارساز 10:30 تا 15:10 ساعت بروکر',
  // §144 (SIG-HIST-1), PROPOSED — his Q3 of 2026-11-22: Set A, his summary's own words.
  titlePast: 'سیگنال‌های این روز (سایه)',
  closePast: 'جمع کردن سیگنال‌های این روز',
  emptyPast: 'در این روز سیگنال سایه‌ای نبود',
  // §150 rows 2–4 (DESK-NOTIFY-1 part A) — APPROVED 2026-11-24; row 19, the voices' save error, APPROVED 2026-11-25.
  notice: {
    label: 'اعلان سیگنال‌های تازه روی دسکتاپ',
    on: 'روشن — هر سیگنال تازهٔ امروز در گوشهٔ صفحه نشان داده می‌شود. برای خاموش کردن بزنید.',
    off: 'خاموش — سیگنال‌های تازه فقط در همین جعبه می‌مانند. برای اعلان روی دسکتاپ بزنید.',
    saveError: 'تنظیم ذخیره نشد — همان‌طور که بود ماند.',
  },
  summary: {
    signals: (n: string): string => `${n} سیگنال`,
    TARGET: (n: string): string => `${n} تارگت`,
    STOP: (n: string): string => `${n} استاپ`,
    BE: (n: string): string => `${n} سربه‌سر`,
    TIME: (n: string): string => `${n} پایان روز`,
    UNFILLED: (n: string): string => `${n} پر نشد`,
    OPEN: (n: string): string => `${n} باز`,
    NOT_JUDGED: (n: string): string => `${n} داوری نشده`,
    taken: (n: string): string => `گرفته‌شده ${n}`,
    line: (parts: readonly string[]): string => parts.join(' · '),
  },
  outcome: { TARGET: 'تارگت', STOP: 'استاپ', BE: 'سربه‌سر', TIME: 'پایان روز', UNFILLED: 'پر نشد' },
  verdict: { OPEN: 'باز', NOT_JUDGED: 'داوری نشده', NO_BAR: 'بدون کندل', NO_SIZE: 'زیر حداقل حجم' },
  action: { TAKEN: 'گرفته‌شده', SENT_UNFILLED: 'فرستاده شد، پر نشد', PLAN_MADE: 'پلن ساخته شد', LET_PASS: 'رها شد', UNKNOWN: 'نامعلوم' },
  dayRule: { BUSY: 'مشغول', CAPPED: 'سقف روز', DAY_STOP: 'توقف روز' },
  dayRuleTitle: { BUSY: 'معاملهٔ خود قانون هنوز باز بود', CAPPED: 'قانون دو معامله‌اش را گرفته بود', DAY_STOP: 'قانون در −2٪ روز را بسته بود' },
  realOpen: 'باز',
  hypothetical: 'با 1٪ از 10 000:',
  details: (time: string): string => `سطح‌های سیگنال ${time}`,
  stats: {
    title: 'سیگنال‌های سایه',
    csv: 'ذخیرهٔ CSV',
    csvDone: 'ذخیره شد در',
    csvNone: 'پوشه‌ای انتخاب نشد — چیزی نوشته نشد.',
    csvRefused: (why: string): string => `ذخیره نشد: ${why}`,
    failed: (why: string): string => `سیگنال‌های سایه خوانده نشد: ${why}`,
  },
  table: {
    caption: 'بر پایهٔ ساختار — آنچه پیمایش قانون از هر سیگنال ساخت، با اندازهٔ خودش (1٪ از 10 000)',
    side: 'سمت',
    structure: 'ساختار',
    hour: 'ساعت',
    allHours: 'همهٔ ساعت‌ها',
    hourOf: (hour: string): string => `${hour}:00`,
    action: 'کاری که کردی',
    region: 'سیگنال‌های سایه بر پایهٔ ساختار',
    head: {
      structure: 'ساختار', signals: 'سیگنال', TARGET: 'تارگت', STOP: 'استاپ', BE: 'سربه‌سر', TIME: 'پایان روز', UNFILLED: 'پر نشد',
      notTaken: 'گرفته‌نشده', taken: 'گرفته‌شده', ruleWouldNot: 'قانون نمی‌گرفت', notJudged: 'داوری نشده',
    },
    total: 'همه',
    sideN: (n: string): string => `n ${n}`,
    interval: (low: string, high: string): string => `${low} … ${high}`,
    small: 'نمونه کم است',
    unknownN: (n: string): string => `معلوم نیست گرفته شد یا نه: ${n}`,
    empty: 'با این فیلترها سیگنال سایه‌ای نیست.',
  },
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
    // §144 (SIG-HIST-1 item 5), PROPOSED.
    reached: (time: string, levels: readonly string[]): string => `تا ${time} قیمت به ${levels.join(' · ')} رسیده بود`,
    notRead: 'قیمت از زمان سیگنال خوانده نشد — پلن بدون آن خط باز شد.',
  },
}

export default words
