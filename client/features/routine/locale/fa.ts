import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §116 — APPROVED by the owner, 2026-11-20 (Q5: his identity example; §124 Q1: «پلی» for the challenge). The stages are `playbook/MARKET_PREP.md`'s («پیش از چارت», «سناریوها و
 * کارت‌های #plan», «دابل‌چک با AI»), its No-Trade line its §2 sentence, «دیدم» and «پنج دقیقه سکوت» the SMB7 ruling's;
 * the account line is §115's card line. The day's call says «ساختار» (D-934).
 */
const fa: Words<typeof en> = {
  offer: 'آیین پیش‌بازار — 5 مرحله',
  start: 'شروع آیین',
  resume: 'ادامهٔ آیین',
  deadline: (time: string): string => `تا ${time} بروکر`,
  done: (time: string): string => `آیین پیش‌بازار انجام شد — ${time}`,
  doneSkipped: (steps: string): string => ` · رد شده: ${steps}`,
  skippedStep: { MORNING: 'کارت صبح', SILENCE: 'پنج دقیقه سکوت' },
  separator: '، ',
  progress: (n: number, of: number): string => `مرحلهٔ ${String(n)} از ${String(of)}`,
  titles: {
    BEFORE_CHART: 'پیش از چارت',
    STRUCTURE: 'ساختار روز',
    SCENARIOS: 'سناریوها و کارت‌های پلن',
    MORNING: 'دابل‌چک با AI',
    SILENCE: 'پنج دقیقه سکوت',
  },
  identity: (text: string): string => `«${text}»`,
  identityMissing: 'جملهٔ هویت معاملاتی هنوز نوشته نشده — در تنظیمات › حساب › «هویت و چالش» بنویسید.',
  account: (budget: string, halved: string | null, daily: string, total: string, half: string): ReactNode =>
    sentence('حساب: بودجهٔ امروز ', ltr(budget), halved === null ? '' : ` ${halved}`, ' · تا سقف روزانه ', ltr(daily), ' · تا سقف کل ', ltr(total), ' · نصف ریسک (', ltr('3%'), ' از پیک): ', half),
  accountUnknown: 'حساب: نامعلوم — نگهبان این حساب را نمی‌پاید',
  halved: '(نصف)',
  yes: 'بله',
  no: 'نه',
  newsHeading: 'خبرهای پرتأثیر امروز — ±15 دقیقه بدون سفارش:',
  newsLine: (broker: string, local: string, name: string, currency: string): string => `${broker} بروکر (${local} شما) — ${name} ${currency}`,
  newsNone: 'امروز خبر پرتأثیری نیست',
  newsUnknown: 'خبر: نامعلوم — تقویم خوانده نشده',
  mood: 'خلق صبح:',
  seen: 'دیدم',
  structure: {
    reading: (label: string): string => `ساختار امروز: ${label}`,
    noReading: 'پرپ خودکار امروز نیست — ساختار را خودتان بگویید.',
    proposal: (label: string, ratio: string, move: string): string => `SIG-A: ${label} · ${ratio} · ${move} ATR`,
    called: (label: string): string => `ساختار شما: ${label}`,
    confirm: 'تأیید',
    change: 'تغییر',
    labels: { UP: 'صعودی', DOWN: 'نزولی', RANGE: 'رنج' },
    strengthAsk: 'قدرت روند؟',
    strengthMove: (move: string): string => `حرکت ${move} × ATR`,
    strength: { STRONG: 'قوی', WEAK: 'ضعیف' },
  },
  scenarios: {
    plans: (n: number): string => `کارت‌های پلن امروز: ${String(n)} — 2 تا 3`,
    levels: 'پلن از سطح پرپ:',
    noLevels: 'امروز سطح پرپ نیست — پلن را با «ساخت پلن» روی یک تحلیل بسازید.',
    lineLabel: 'چه چیزی مرا بیرون نگه می‌دارد (No-Trade)',
    linePrefill: 'No-Trade: وسط رنج / خلاف روز / بعد از E-Gap',
    write: 'ثبت خط No-Trade',
    written: 'خط No-Trade ثبت شد ✓',
    next: 'بعدی',
  },
  morning: {
    ask: 'کارت صبح پرپ شما را چک می‌کند — اختیاری، هرگز خودکار.',
    make: 'کارت صبح',
    making: 'در حال نوشتن…',
    made: 'کارت صبح نوشته شد.',
    skip: 'رد کردن',
  },
  silence: { ask: 'چارت را ببندید. پنج دقیقه هیچ.', skip: 'رد کردن' },
  keys: (back: string): string => `1 / 2 / 3 انتخاب · ${back} قبلی · Esc بعداً`,
  later: 'بعداً',
  saved: 'آیین پیش‌بازار ثبت شد.',
  noTradeSaved: 'خط No-Trade ثبت شد.',
  saveError: 'ذخیره نشد — جای شما ماند؛ دوباره امتحان کنید.',
  settings: {
    title: 'هویت و چالش',
    identity: 'هویت معاملاتی (یک جمله)',
    identityHint: 'نمونه: من معامله‌گری هستم که فقط پلنِ نوشته‌شده را اجرا می‌کند.',
    identityError: 'یک جمله: یک خط، حداکثر 200 نویسه',
    challenge: 'چالش 30 روزهٔ یک پلی',
    challengeFrom: (day: string): string => `از ${day} — 30 روز، فقط پلی‌های فهرست این حساب`,
    challengeStarts: 'با ذخیره، از امروز شروع می‌شود',
    noList: 'این حساب فهرست پلی ندارد — در «قوانین پراپ» بنویسید؛ تا آن وقت چالش چیزی نمی‌شمارد.',
  },
  stats: {
    identity: (text: string): string => `هویت: «${text}»`,
    challenge: (day: number, adherent: number): string => `چالش یک پلی: روز ${String(day)} از 30 · پایبند ${String(adherent)}`,
    over: (adherent: number): string => `چالش یک پلی تمام شد: پایبند ${String(adherent)} از 30`,
    broken: (days: string): string => ` · شکسته: ${days}`,
    noList: 'چالش یک پلی: این حساب فهرست پلی ندارد — چیزی شمرده نمی‌شود',
  },
}

export default fa
