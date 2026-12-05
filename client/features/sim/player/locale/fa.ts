import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §106 — **APPROVED by the owner, 2026-11-02** (SIM-4). Figures Latin (UX rule 5). */
const fa: Words<typeof en> = {
  switch: 'بازیکن مکانیکی',
  noRiskPct: 'درصد ریسک حساب شبیه‌ساز تعیین نشده — بازیکن معامله‌ای نمی‌گیرد',
  line: (net: string, currency: string, r: string | null, trades: number): ReactNode =>
    sentence('مکانیکی: ', ltr(`${net} ${currency}`), r === null ? '' : sentence(' · ', ltr(`${r}R`)), ` · ${String(trades)} معامله`),
  open: (count: number): string => `${String(count)} باز`,
  noTrade: 'مکانیکی: معامله‌ای نبود',
  badge: 'مکانیکی',
  failed: 'بازیکن تغییر نکرد — دوباره امتحان کنید',
  held: 'یک حساب مکانیکی قبلی هنوز لاگین بازیکن را دارد — برای شروع دوباره، آن را در «حساب‌ها» حذف کنید',
}

export default fa
