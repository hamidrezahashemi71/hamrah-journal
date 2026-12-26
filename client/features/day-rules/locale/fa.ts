import { shortMoodName } from '../../../../shared/day-mood/gate.ts'
import { MOODS, type Mood } from '../../../../shared/schemas/day-mood.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

const short = Object.fromEntries(MOODS.map((mood) => [mood, shortMoodName(mood, 'fa')])) as Readonly<Record<Mood, string>>

/** §79 — the owner's brief of 2026-10-21 (GREEN-2): the banner's sentence is his words («دفعات دیدن موجودی», also his, left the review in UX-6A item 5, D-812). */
const words: Words<typeof en> = {
  short,
  banner: (mood: string): string => `حال ثبت‌شده: ${mood} — طبق قانون Q1 امروز تمام است`,
  gateRow: (mood: string): string => `✖ Q1 — حال ${mood} ثبت شد؛ امروز تمام است`,
  settings: {
    account: 'حساب',
    noAccount: 'هنوز حسابی ساخته نشده است.',
    // §80 — PROPOSED (PROP-2): an archived account in the picker.
    archived: (name: string): string => `${name} (بایگانی)`,
    dayRules: 'قوانین روز',
    maxTrades: 'حداکثر معامله در روز',
    maxTradesHint: 'یک پیرامید یک معامله است. نوار نگهبان آن‌ها را می‌شمارد؛ آخرینش پایان روز است. خالی یعنی غیرفعال.',
    maxTradesError: 'یک عدد صحیح بین 1 و 1000 وارد کنید، مثلاً 2 — یا برای غیرفعال کردن خالی بگذارید.',
    endMoods: 'حال‌های پایان روز',
    endMoodsHint: 'ثبت یکی از این حال‌ها طبق قانون Q1 روز را تا پایان روز بروکر تمام می‌کند. هیچ‌کدام یعنی غیرفعال.',
    balance: 'نمایش موجودی در طول روز',
    balanceHint: 'پیش‌فرض: خاموش برای حساب پراپ. خاموش که باشد، موجودی و پول امروز •••• می‌شوند؛ R، بودجه به درصد، ریسک باز و شناور می‌مانند.',
    // §81 — PROPOSED (GREEN-3).
    firstTouch: 'هشدار ورود «تاچ اول»',
    firstTouchHint: 'وقتی در فرم پلن «تاچ اول» را انتخاب کنید، همین جمله با ⚠ نشان داده می‌شود. فقط هشدار است.',
    firstTouchError: 'یک خط بین 1 تا 120 نویسه بنویسید.',
    missedUrge: 'دقیقه‌های «حس جبران؟» بعد از پلیِ از دست‌رفته',
    missedUrgeHint: 'تا این چند دقیقه بعد از «از دست رفت»، پنل حجم ⚠ «حس جبران؟» نشان می‌دهد. 0 یعنی غیرفعال.',
    missedUrgeError: 'یک عدد صحیح بین 0 و 240 وارد کنید، مثلاً 60.',
    // §186 — approved, four rows in his words (SIZE-CEIL-1): the four figures of a new plan's ceiling.
    ceiling: {
      plan_min_bp: {
        label: 'کمترین ریسک برای پلن تازه (%)',
        hint: 'از موجودی اول روز بروکر. اگر سقف ریسک از این کمتر شود، پلن تازه‌ای در کار نیست. خالی یعنی غیرفعال.',
        error: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 0.10 — یا برای غیرفعال کردن خالی بگذارید.',
      },
      day_stop_losses: {
        label: 'تعداد معامله‌های زیان‌ده که روز را برای پلن تازه تمام می‌کند',
        hint: 'در روز بروکر و روی همهٔ نمادها شمرده می‌شود. دو نیمهٔ یک پلن که با هم بسته شوند یک بار حساب می‌شوند (کادر بعد). خالی یعنی غیرفعال.',
        error: 'یک عدد صحیح بین 1 و 99 وارد کنید، مثلاً 2 — یا برای غیرفعال کردن خالی بگذارید.',
      },
      day_stop_group_seconds: {
        label: 'دو معاملهٔ زیان‌ده با این فاصله یکی حساب می‌شود (ثانیه)',
        hint: 'فقط برای معامله‌های زیان‌ده یک نماد و یک جهت. 0 یعنی هر کدام جدا شمرده می‌شود.',
        error: 'یک عدد صحیح بین 0 و 3600 وارد کنید، مثلاً 60.',
      },
      week_kill_r_hundredths: {
        label: 'ضرر هفتگی که نماد را متوقف می‌کند (R)',
        hint: 'وقتی هفتهٔ یک نماد به منفی این مقدار R برسد، تا دوشنبه 00:00 بروکر پلن تازه نمی‌گیرد. خالی یعنی غیرفعال.',
        error: 'عددی بین 0.01 و 1000.00 وارد کنید، مثلاً 4.00 — یا برای غیرفعال کردن خالی بگذارید.',
      },
    },
    loadError: 'قوانین روز خوانده نشد.',
    saveError: 'ذخیره نشد — دوباره امتحان کنید.',
  },
  // §162 — APPROVED by the owner 2026-12-04 19:46: the header eye's words (journal `header.showBalance` / `header.hideBalance`), for the eye on «آمار» and in the reconcile dialog.
  eye: { show: 'نمایش موجودی', hide: 'پنهان کردن موجودی' },
}

export default words
