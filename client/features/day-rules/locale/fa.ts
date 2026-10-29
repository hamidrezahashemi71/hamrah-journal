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
    title: 'حساب',
    intro: 'قوانین روز معاملاتی یک حساب. فقط هشدار می‌دهند؛ هیچ چیزی مسدود نمی‌شود.',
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
    firstTouchHint: 'وقتی در پنل حجم «تاچ اول» را انتخاب کنید، همین جمله با ⚠ نشان داده می‌شود. فقط هشدار است.',
    firstTouchError: 'یک خط بین 1 تا 120 نویسه بنویسید.',
    missedUrge: 'دقیقه‌های «حس جبران؟» بعد از ستاپ از دست‌رفته',
    missedUrgeHint: 'تا این چند دقیقه بعد از «از دست رفت»، پنل حجم ⚠ «حس جبران؟» نشان می‌دهد. 0 یعنی غیرفعال.',
    missedUrgeError: 'یک عدد صحیح بین 0 و 240 وارد کنید، مثلاً 60.',
    save: 'ذخیره',
    saving: 'در حال ذخیره…',
    saved: 'ذخیره شد.',
    loadError: 'قوانین روز خوانده نشد.',
    saveError: 'ذخیره نشد — دوباره امتحان کنید.',
  },
}

export default words
