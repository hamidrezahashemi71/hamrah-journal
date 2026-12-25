import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §182 — **APPROVED, 2026-12-25**, `noStart` in his words. The title is his; «برد», «باخت» and «خالص» are «کارنامهٔ روز»'s
 * approved words (§165), «نرخ برد» is «آمار»'s, the weekdays the simulator's.
 */
const words: Words<typeof en> = {
  title: 'نقشهٔ عملکرد',
  earlier: '6 ماه قبل',
  later: '6 ماه بعد',
  grid: 'روزها',
  trades: 'معامله',
  wins: 'برد',
  losses: 'باخت',
  winRate: 'نرخ برد',
  net: 'خالص',
  best: 'بهترین روز',
  worst: 'بدترین روز',
  counts: (trades: number, wins: number, losses: number): ReactNode =>
    sentence(ltr(String(trades)), ' معامله · ', ltr(String(wins)), ' برد · ', ltr(String(losses)), ' باخت'),
  noTrade: 'بدون معامله',
  noStart: 'بی‌رنگ: این روز موجودی اول روز ندارد',
  notRead: 'نقشهٔ عملکرد خوانده نشد.',
  weekdays: { sunday: 'یکشنبه', monday: 'دوشنبه', tuesday: 'سه‌شنبه', wednesday: 'چهارشنبه', thursday: 'پنجشنبه', friday: 'جمعه', saturday: 'شنبه' },
}

export default words
