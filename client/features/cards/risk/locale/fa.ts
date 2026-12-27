import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import { HUNDREDTHS_SCALE, refusalOf } from '../format.ts'
import type en from './en.ts'

/**
 * A box that will not read, said in Farsi from the fact rather than from the English sentence (D-164):
 * `decimalProblem` in `shared/price.ts` names what is wrong, and only the wording is decided here.
 */
function refusal(text: string, scale: number, notNumber: string, tooPrecise: (decimals: number) => string): string | null {
  const found = refusalOf(text, scale)
  if (found === null) return null
  if (found.problem === 'notNumber') return `${notNumber}: ${found.text}`
  if (found.problem === 'tooPrecise') return `${tooPrecise(found.decimals)}: ${found.text}`
  return `این عدد برای ثبت دقیق بیش از حد بزرگ است: ${found.text}`
}

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §4 (D-162), the break-even pair in §14, and the copy icons in §15. Every figure inside a Farsi sentence is
 * isolated, so `2.00` and `4402.00` read as MetaTrader prints them while the sentence runs right to left.
 */
const fa = {
  position: {
    legend: 'پوزیشن',
    entry: 'قیمت ورود',
    stop: 'حد ضرر',
    target: 'حد سود',
    /** §27, approved by the owner 2026-10-08. */
    pickSymbolFirst: 'اول نماد را انتخاب کنید — قالب قیمت به آن بستگی دارد.',
  },
  fields: {
    symbol: 'نماد',
    direction: 'جهت',
    long: 'خرید',
    short: 'فروش',
    riskPct: 'ریسک %',
    riskAmount: 'مبلغ ریسک',
    volume: 'حجم',
    volumeLots: 'حجم (لات)',
    notes: 'توضیحات',
    // §52 — the next step is his sentence (RULED 2026-10-12, applied in UX-5); the rest is reworded to «مشخصات», still PROPOSED.
    noInstruments: 'این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده، پس پوزیشن قیمت‌گذاری نمی‌شود. در صفحهٔ متاتریدر، از «ثبت مشخصات»، مشخصات این نماد را ثبت کنید. بقیهٔ کارت ذخیره می‌شود.',
    noBalance: 'موجودی حساب هنوز بارگذاری نشده، پس درصد ریسک و حجم هنوز محاسبه نمی‌شود. بقیهٔ این کارت ذخیره می‌شود.',
    symbolDefault: 'پیش‌فرض نماد',
    blankRisk: 'ریسک را به درصد وارد کنید — خانهٔ خالی 0% ذخیره می‌شود.',
  },
  groups: {
    plan: 'ریسک و حجم',
    trade: 'حجم و ریسک',
  },
  hints: {
    ofBalance: 'از موجودی',
    inMoney: 'یا به مبلغ بنویسید',
    computed: 'محاسبه‌شده',
    sent: 'حجمی که ارسال شد',
  },
  readout: {
    risk: 'ریسک',
    rr: 'R:R',
    size: 'حجم',
    breakEven: 'سربه‌سر',
    beforeCosts: 'درصد برد لازم، بدون احتساب هزینه‌ها',
    lots: (lots: string): ReactNode => sentence(ltr(lots), ' لات'),
    noStop: 'حد ضرر روی قیمت ورود است، پس ریسکی برای محاسبهٔ حجم وجود ندارد.',
    belowMinLot: 'حتی کمترین حجم هم بیش از این ریسک دارد، پس این معامله با این ریسک ممکن نیست.',
  },
  /** Approved by the owner in `FARSI_COPY_REVIEW.md` §15 (14b). */
  copy: {
    volume: 'کپی حجم',
    entry: 'کپی قیمت ورود',
    stop: 'کپی حد ضرر',
    target: 'کپی حد سود',
    done: 'کپی شد',
    failed: 'کپی نشد — کلیپ‌بورد هنوز محتوای قبلی را دارد.',
  },
  advice: {
    rrUnder: (limit: string, target: string | null): ReactNode =>
      sentence(
        'کمتر از حداقل R:R شما (',
        ltr(limit),
        ').',
        target === null ? null : sentence(' حد سود ', ltr(target), ' به آن می‌رسد.'),
      ),
    riskOver: (limit: string, lots: string | null): ReactNode =>
      sentence(
        'بیشتر از سقف ریسک شما (',
        ltr(limit),
        ').',
        lots === null
          ? ' با این حد ضرر هیچ حجمی در محدوده نمی‌ماند.'
          : sentence(' با ', ltr(lots), ' لات در محدوده می‌مانید.'),
      ),
  },
  mark: {
    rrUnder: (limit: string): ReactNode => sentence('زیر حداقل ', ltr(limit)),
    riskOver: (limit: string): ReactNode => sentence('بالای سقف ', ltr(limit)),
  },
  /** 14f (D-220) — `FARSI_COPY_REVIEW.md` §18, approved by the owner. */
  within: {
    risk: (actual: string, limit: string): ReactNode =>
      sentence(ltr(actual), ' از سقف ریسک شما (', ltr(limit), ').'),
    rrAt: (actual: string, limit: string): ReactNode =>
      sentence(ltr(actual), '، برابر حداقل R:R شما (', ltr(limit), ').'),
    rrAbove: (actual: string, limit: string): ReactNode =>
      sentence(ltr(actual), '، بالاتر از حداقل R:R شما (', ltr(limit), ').'),
  },
  withinMark: {
    risk: (limit: string): ReactNode => sentence('در سقف ', ltr(limit)),
    rr: (limit: string): ReactNode => sentence('حداقل ', ltr(limit), ' رعایت شده'),
  },
  unchecked: {
    noCeiling: 'برای این حساب سقف ریسک تعیین نشده است.',
    noFloor: 'برای این حساب حداقل R:R تعیین نشده است.',
    noTarget: 'حد سود ندارد، پس R:R بررسی نمی‌شود.',
  },
  /** SIZE-CEIL-1 — `FARSI_COPY_REVIEW.md` §187, APPROVED, the rooms, the week’s stop and NO_FRAME in his wording (2026-12-27); «معاملهٔ زیان‌ده» is his word (2026-12-26). */
  ceiling: {
    sized: (money: string, pct: string, limit: string): ReactNode => sentence('سقف: ', ltr(money), ' (', ltr(pct), ') — ', limit),
    limit: { FRAME: 'قاب نماد', SYMBOL_DAY: 'باقی‌ماندهٔ سقف روز نماد', ACCOUNT_DAY: 'باقی‌ماندهٔ سقف روز حساب', OPEN_RISK: 'باقی‌ماندهٔ ریسک باز' },
    above: 'بیشتر از سقف',
    belowMin: (money: string, pct: string, limit: string): ReactNode => sentence('پلن تازه نه — سقف ', ltr(money), ' (', ltr(pct), ') زیر کمترین ریسک پلن است: ', limit),
    belowMinBare: 'پلن تازه نه — سقف زیر کمترین ریسک پلن است',
    dayStop: (losses: string): ReactNode => sentence('پلن تازه نه — توقف روز (', ltr(losses), ' معاملهٔ زیان‌ده)'),
    weekKill: (symbol: string, r: string): ReactNode => sentence('پلن تازه نه — توقف هفتگی ', ltr(symbol), ' (', ltr(r), ')'),
    unknown: (why: string): ReactNode => `سقف معلوم نیست — ${why}`,
    why: {
      NO_READ: 'معامله‌های امروز از متاتریدر خوانده نشد',
      NO_FRAME: 'برای این نماد «ریسک هر نماد» تنظیم نشده است',
      CLOSE_WITHOUT_CARD: 'یک معاملهٔ بسته‌شدهٔ امروز هنوز کارت ندارد',
      OPEN_RISK_UNKNOWN: 'یک پوزیشن باز حد ضرر ندارد یا قیمت‌گذاری نمی‌شود',
      NOT_TODAY: 'فقط در صفحهٔ امروز خوانده می‌شود',
      NOT_READ: 'نگهبان ریسک هنوز پاسخ نداده است',
      NOT_WATCHING: 'نگهبان ریسک الان این حساب را زیر نظر ندارد',
      ABSENT: 'نگهبان ریسک برای این نماد سقفی نداده است',
    },
  },
  /** The same scales the English refusals pass — `HUNDREDTHS_SCALE`, never a copy of its value. */
  /** PLAN-2 item 1 (§88): «قیمت لحظه‌ای» کنار «قیمت ورود». */
  liveEntry: {
    button: 'قیمت لحظه‌ای',
    age: (seconds: number): string => `${String(seconds)} ثانیه پیش`,
    noSymbol: 'اول نماد را انتخاب کنید',
    noSide: 'اول جهت را انتخاب کنید',
    absent: {
      connector: 'اتصال به متاتریدر برقرار نیست',
      route: 'اتصال به متاتریدر برقرار نیست',
      terminal: 'ترمینال متاتریدر پاسخ نمی‌دهد',
      unreadable: 'پاسخ متاتریدر خوانا نبود',
      'other-account': 'متاتریدر روی حساب دیگری است',
      'undefined-symbol': 'این حساب مشخصات این نماد را ثبت نکرده است',
      scale: 'رقم‌های اعشار این نماد با متاتریدر یکی نیست',
      'no-price': 'متاتریدر برای این نماد قیمتی ندارد',
      'no-clock': 'ساعت بروکر هنوز برای این حساب سنجیده نشده است: اول یک روز را از متاتریدر همگام کنید.',
      stale: 'قیمت متاتریدر قدیمی است (بیش از 10 ثانیه — بازار بسته؟)',
    },
  },
  refuse: {
    price: (text: string, priceScale: number): string | null =>
      refusal(text, priceScale, 'قیمت معتبر نیست', (decimals) => `قیمت این نماد ${String(decimals)} رقم اعشار دارد`),
    volume: (text: string): string | null =>
      refusal(text, HUNDREDTHS_SCALE, 'حجم معتبر نیست', (decimals) => `حجم اینجا ${String(decimals)} رقم اعشار دارد`),
    percentage: (text: string): string | null =>
      refusal(text, HUNDREDTHS_SCALE, 'درصد معتبر نیست', (decimals) => `درصد اینجا ${String(decimals)} رقم اعشار دارد`),

    /** §27, the same approved sentence as `position.pickSymbolFirst` (D-305). */
    awaitingScale: 'اول نماد را انتخاب کنید — قالب قیمت به آن بستگی دارد.',
  },
} satisfies Words<typeof en>

export default fa
