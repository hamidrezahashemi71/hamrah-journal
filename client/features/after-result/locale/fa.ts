import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §133 — APPROVED by the owner, 2026-11-20 (Q1 «حرکت از دست‌رفته», Q2 «دلیل ورود:»). «طبق پلن؟» and «چه چیزی مرا وارد کرد؟» are the brief's words (HOUG-1);
 * the six answers are the brief's list in his Farsi; «حالت الان؟» and the moods' names are the day-mood's (§73, §79).
 */
const words: Words<typeof en> = {
  title: 'پس از نتیجه',
  side: { LONG: 'خرید', SHORT: 'فروش' },
  progress: (result: number, results: number, question: number, questions: number): string =>
    `نتیجهٔ ${String(result)} از ${String(results)} · سؤال ${String(question)} از ${String(questions)}`,
  questions: {
    adherence: 'طبق پلن؟',
    trigger: 'چه چیزی مرا وارد کرد؟',
  },
  short: { mood: 'حالت الان', adherence: 'طبق پلن', trigger: 'چه چیزی مرا وارد کرد' },
  adherence: { YES: 'بله', PARTLY: 'تا حدی', NO: 'نه' },
  trigger: {
    BOREDOM: 'کسالت',
    RECOVER_LOSS: 'جبران ضرر',
    MISSED_MOVE: 'حرکت از دست‌رفته',
    FEAR_GIVING_BACK: 'ترس از پس دادن سود',
    LONG_WAIT: 'انتظار طولانی',
    CLEAR_SETUP: 'ستاپ واضح',
  },
  keys: (count: number): string => `1–${String(count)} پاسخ · Esc بستن`,
  // §149 APPROVED 2026-11-24 (UX-12 item 8): «جدا پاسخ می‌دهم» is his word (the week note, ruled 14:51); Q1 the count's noun.
  group: {
    count: (trades: number): string => `${String(trades)} معامله`,
    split: 'جدا پاسخ می‌دهم',
  },
  warning: {
    title: 'بی‌پاسخ می‌ماند:',
    more: (results: number): string => `و ${String(results)} نتیجهٔ دیگر`,
    later: 'پس از «پایان روز» دوباره پرسیده می‌شود.',
    keepAnswering: 'ادامهٔ پاسخ',
    close: 'بستن بدون پاسخ',
  },
  saveError: 'ذخیره نشد — دوباره بزنید.',
  line: {
    mood: 'حالت:',
    adherence: 'طبق پلن:',
    trigger: 'دلیل ورود:',
    answer: 'پاسخ دادن',
  },
  strip: {
    count: (results: number): string => `پاسخ‌های مانده: ${String(results)} نتیجه`,
    answer: 'پاسخ دادن',
  },
}

export default words
