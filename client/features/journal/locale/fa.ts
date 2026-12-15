import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §68 — APPROVED 2026-10-18 (FIELD-1A, D-573): the trades that closed on a day. */
const trades = (closed: number): string => (closed === 0 ? 'بدون معامله' : `${String(closed)} معامله`)

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §1 (D-162), and `dayLimit` in §14. The Latin month label sits inside a Farsi
 * sentence, so it is isolated — the sentence runs right to left around a figure that reads left to right.
 */
const fa = {
  toolbar: {
    accounts: 'حساب‌ها',
  },
  header: {
    previousMonth: 'ماه قبل',
    nextMonth: 'ماه بعد',
    today: 'امروز',
    balance: 'موجودی',
    unavailable: 'در دسترس نیست',
    /** §62 — APPROVED by the owner, 2026-10-14 (CTX-1's brief: the start with its cents, both tooltips kept). */
    change: 'تغییر از شروع، بدون واریز و برداشت',
    start: 'شروع از',
    // §73 — PROPOSED (FIELD-1F). «تاریخچهٔ کانتکست» and «حال و هوا» are his words; «کانتکست» → «ساختار» by his SMB7
    // ruling 5a (§114, PROPOSED).
    contextHistory: 'تاریخچهٔ ساختار',
    moodHistory: 'حال و هوا',
    all: (count: number): string => `همه (${String(count)})`,
    allContext: (day: string): string => `همهٔ تغییرات ساختار — ${day}`,
    allMood: (day: string): string => `همهٔ تغییرات حال و هوا — ${day}`,
    /** §68 — APPROVED 2026-10-18 (FIELD-1A, D-576). */
    hideBalance: 'پنهان کردن موجودی',
    showBalance: 'نمایش موجودی',
  },
  days: {
    label: 'روزها',
    tab: (day: string, closed: number): string => `${day}، ${trades(closed)}`,
    trades,
    // §75 — the owner's word (FIELD-2's brief).
    marketClosed: 'بازار بسته',
    // §175 row 1 — his letters, ruled 2026-12-07 15:45 (UX-14 item 1, Q2 = A): one letter each.
    weekdays: { sunday: 'ی', monday: 'د', tuesday: 'س', wednesday: 'چ', thursday: 'پ', friday: 'ج', saturday: 'ش' },
  },
  dayLimit: {
    under: (loss: string, limit: string): ReactNode =>
      sentence('امروز ', ltr(loss), ' ضرر کرده‌اید. سقف ضرر روزانهٔ شما ', ltr(limit), ' است.'),
    reached: (loss: string, limit: string): ReactNode =>
      sentence(
        'امروز ',
        ltr(loss),
        ' ضرر کرده‌اید — به سقف ضرر روزانهٔ شما (',
        ltr(limit),
        ') رسیده‌اید. طبق قاعدهٔ خودتان، امروز دیگر معامله نکنید.',
      ),
    past: (loss: string, limit: string): ReactNode => sentence('ضرر ', ltr(loss), ' · بیش از سقف روزانهٔ ', ltr(limit)),
  },
  /** 14f (D-221) — `FARSI_COPY_REVIEW.md` §18, approved by the owner. */
  tally: (trades: number, results: number): ReactNode =>
    sentence(ltr(String(trades)), ' معامله · ', ltr(String(results)), ' نتیجه'),
  page: {
    emptyMonth: (month: string): ReactNode =>
      sentence('در ', ltr(month), ' هنوز چیزی ثبت نشده. برای شروع یک روز را انتخاب کنید.'),
    monthCount: (total: number): ReactNode => `${String(total)} کارت در این ماه. یک روز را انتخاب کنید.`,
    emptyDay: 'برای این روز هنوز چیزی ثبت نشده. با یک کارت شروع کنید.',
  },
  unavailable: {
    title: 'این حساب باز نشد',
  },
} satisfies Words<typeof en>

export default fa
