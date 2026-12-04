import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §103, approved 2026-11-01 — «ابطال رخ داد: M5 زیر … بست» is his (the brief of 2026-10-30); the rest, from §100's
 * «قواعد اجرا» words, he approved as proposed, on his clock. Figures and times are Latin (UX rule 5).
 */
const words: Words<typeof en> = {
  invalidation: {
    M5_CLOSE_BEYOND: {
      LONG: (level: string, time: string): string => `ابطال رخ داد: M5 زیر ${level} بست · ${time}`,
      SHORT: (level: string, time: string): string => `ابطال رخ داد: M5 بالای ${level} بست · ${time}`,
    },
    TRADES_BEYOND: {
      LONG: (level: string, time: string): string => `ابطال رخ داد: معامله زیر ${level} · ${time}`,
      SHORT: (level: string, time: string): string => `ابطال رخ داد: معامله بالای ${level} · ${time}`,
    },
  },
  oneR: (price: string, time: string): string => `1R رسید: ${price} · ${time}`,
  leg2: {
    LONG: (time: string): string => `شرط لگ 2: سیگنال تازهٔ M5 خرید · ${time}`,
    SHORT: (time: string): string => `شرط لگ 2: سیگنال تازهٔ M5 فروش · ${time}`,
  },
  exit: (time: string): string => `زمان خروج رسید: ${time}`,
  /** PLAN-CANCEL-1A (D-1044), §138, APPROVED 2026-11-20 — «لمس» his own word for it («لغو ساختاری ⇥ لمس 3560.00»). */
  structural: (level: string, time: string): string => `لغو ساختاری رخ داد: لمس ${level} · ${time}`,
  sound: {
    title: 'صدای شرط‌های پلن',
    // §150 row 12 — APPROVED 2026-11-24 (DESK-NOTIFY-1B, D-1137): the speaker's tooltip; its name is `title`.
    on: 'روشن — وقتی قاعدهٔ یک پلن بزند، صدایی کوتاه. برای خاموش کردن بزنید.',
    off: 'خاموش. برای روشن کردن بزنید.',
  },
}

export default words
