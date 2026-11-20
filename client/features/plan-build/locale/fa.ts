import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §100 — PROPOSED with the PLAN-3 plan, approved with it 2026-10-30 (PLAN-3, D-835…D-839). */
const fa = {
  zone: { LONG: '#plan خرید', SHORT: '#plan فروش' },
  scenario: 'ساخت #plan',
  reading: 'خواندن بستهٔ قیمت…',
  failed: (why: string): string => `پلن ساخته نشد — ${why}`,
  refusal: {
    NO_ANSWER: 'این پاسخ در ژورنال نیست.',
    NO_SCENARIO: 'در این پاسخ سناریو یا ناحیه‌ای برای ساختن نیست.',
    NO_LOGIN: 'ساعت بروکر برای این حساب هنوز سنجیده نشده.',
    NO_SYMBOL: 'این حساب مشخصات این نماد را ندارد.',
    NO_BARS: 'کندل‌های متاتریدر خوانده نشد.',
    NO_PREP: 'سطوح این کارت پرپ در ژورنال نیست.',
    UNREACHABLE: 'ژورنال پاسخ نداد.',
  },
  // §115 (PREP-1) — APPROVED by the owner, 2026-11-20.
  prepLevel: { OR_HIGH: 'سقف OR (01:00–09:30)', OR_LOW: 'کف OR (01:00–09:30)' },
  source: {
    level: (name: string): string => `از ${name}`,
    packBar: 'از بستهٔ قیمت (H1)',
    stop: (k: string, family: string): string => `لبهٔ ناحیه + ATR×${k} (${family})`,
    nextLevel: (name: string): string => `سطح بعدی: ${name}`,
    measuredMove: (from: string, to: string): string => `measured move 1× (${from} → ${to})`,
    panel: 'پنل',
    manual: 'دستی',
    rule: (reason: string): string => `قاعده: ${reason}`,
    auto1r: '1R خودکار', // §121 (UX-8 A3)
  },
  twoR: (price: string): string => `2R: ${price}`, // §121 (UX-8 A3)
  gap: {
    NOT_IN_PACK: (figure: string): string => `قیمت سناریو ${figure} در بستهٔ قیمت نیست — ورود را دستی بنویسید.`,
    NO_ATR: 'حد ضرر نیست: کمتر از 14 کندل بستهٔ M5 برای سنجیدن ATR.',
    NOT_POSITIVE: 'حد ضرر نیست: بافر آن را زیر صفر می‌برد.',
    NO_NEXT_LEVEL: 'حد سود نیست: سطح بعدی در بستهٔ قیمت نیست.',
    AFTER_TRIGGER: 'ورود، حد ضرر و حد سود بعد از تریگر — ارقام تقریبی‌شان در متن پلن است.', // §121 (UX-8 A1)
  },
  atrHint: 'ATR: میانگین دامنهٔ 14 کندل بستهٔ M5 (سقف − کف).',
  prepLink: 'پلن پرپ — «از تحلیل» باید همان کارت پرپ بماند.', // §122 Q1, APPROVED 2026-11-20: the shorter sentence
  grade: {
    label: 'درجهٔ پلن',
    line: (grade: string): string => `درجهٔ پلن: ${grade}`,
    reason: {
      WITH: 'هم‌جهت', RANGE: 'رنج', AGAINST: 'خلاف', NEWS: 'نزدیک خبر', AGAINST_NEWS: 'خلاف، نزدیک خبر', UNSET: 'بدون ساختار',
      // UX-8 A4 (§121): a prep level, by where it stands against the 09:30 close.
      AHEAD_NEAREST: 'نزدیک‌ترین سطح در مسیر روند', AHEAD_FURTHER: 'سطح دوم در مسیر', BEHIND: 'پشت قیمت', NO_ROOM: 'جای ساختاری کمتر از 1R',
    },
    proposal: (grade: string, why: string): string => `پیشنهاد Claude: ${grade} — ${why}`,
  },
  rules: {
    title: 'قواعد اجرا',
    invalidation: {
      M5_CLOSE_BEYOND: { LONG: (level: string): string => `ابطال: بسته‌شدن M5 زیر ${level}`, SHORT: (level: string): string => `ابطال: بسته‌شدن M5 بالای ${level}` },
      TRADES_BEYOND: { LONG: (level: string): string => `ابطال: معامله زیر ${level}`, SHORT: (level: string): string => `ابطال: معامله بالای ${level}` },
    },
    at1r: { BREAKEVEN: (price: string): string => `در 1R (${price}): سربه‌سر`, PARTIAL_BREAKEVEN: (price: string): string => `در 1R (${price}): پارشیال + سربه‌سر` },
    leg2: { FRESH_M5_SIGNAL: 'لگ 2: فقط با سیگنال تازهٔ M5 هم‌جهت', NONE: 'لگ 2: ندارد' },
    exitBy: (time: string): string => `خروج تا ${time}`,
  },
  entryFar: (multiple: string): string => `ورود دور از سطح پلن (${multiple}×ATR)`,
  settings: {
    title: 'قواعد پلن',
    stop: { SP2L: 'بافر استاپ SP2L (×ATR)', BLSH: 'بافر استاپ BLSH (×ATR)', TREND: 'بافر استاپ TREND (×ATR)' },
    entryFar: 'ورود دور از سطح — بیش از (×ATR)',
    error: 'ضریبی بین 0.10 و 5.00.',
  },
} satisfies Words<typeof en>

export default fa
