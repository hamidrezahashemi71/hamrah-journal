import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type { Pair } from '../pairs.ts'
import type en from './en.ts'

/**
 * §107 — **APPROVED by the owner, 2026-11-02** (SIG-C; his rulings in STATS-1A's brief: every word stands). His brief's line is «سلامت لبه ۶۰ روز: +9.8R · ۱۱ روز ترند · افت
 * ۵.۱٪» and «نمونه کم»; the digits are Latin here (UX rule 5, `no-locale-digits.test.ts`), R and % to two places as
 * every other R in the journal. The rest is proposed.
 *
 * GUARD-BOX-1 C1 (D-1139): every figure isolated left to right — his screen drew «-20 · 4.01R روز ترند · افت %9.78», the
 * minus on the day count and the % on the wrong side, from one plain string. The header's two lines are pairs (the words
 * unchanged, « · » become the ruled gaps); the #trade's line keeps its sentence, its figures each in a `<bdi>`.
 */
const words: Words<typeof en> = {
  health: (days: number, r: string, trendDays: number, drawdown: string): Pair[] => [
    { name: `سلامت لبه ${String(days)} روز:`, figure: r, order: 'name-first' },
    { name: 'روز ترند', figure: String(trendDays), order: 'figure-first' },
    { name: 'افت', figure: drawdown, order: 'name-first' },
  ],
  few: 'نمونه کم',
  week: (money: string, currency: string, r: string, trades: number): Pair[] => [
    { name: 'فاصلهٔ اجرا، هفتهٔ گذشته:', figure: `${money} ${currency}`, order: 'name-first' },
    { name: '', figure: r, order: 'name-first' },
    { name: 'معامله', figure: String(trades), order: 'figure-first' },
  ],
  trade: (entry: string, exit: string, outcome: string, r: string, money: string, currency: string): ReactNode =>
    sentence('بک‌تست: ورود ', ltr(entry), ' · خروج ', ltr(exit), ` (${outcome}) — فاصله `, ltr(r), ' · ', ltr(`${money} ${currency}`)),
  tradeUnfilled: (r: string, money: string, currency: string): ReactNode =>
    sentence('بک‌تست: پر نشد — فاصله ', ltr(r), ' · ', ltr(`${money} ${currency}`)),
  outcome: { TARGET: 'هدف', STOP: 'استاپ', BE: 'سربه‌سر', TIME: 'پایان روز' },
}

export default words
