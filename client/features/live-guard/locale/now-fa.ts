import type { ReactNode } from 'react'

import { shortMoodName } from '../../../../shared/day-mood/gate.ts'
import type { Mood } from '../../../../shared/schemas/day-mood.ts'
import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type now from './now-en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §160 rows 1–25 — **APPROVED by the owner, 2026-12-04 15:53, every row as proposed** (GUARD-BOX-1,
 * BATCH 5 session 2; shown to him in one table and asked once). His words reused where they were: «نگهبان ریسک» and
 * «نامعلوم» and «بیکار» (§40), «باقی‌مانده» (§42), «معامله» (§79), «افت روزانه» / «افت کل» (§80), «جمع کردن» (§75),
 * «روز تمام شد» (day-end's), «حال» (R29's). Figures Latin and isolated.
 */
const words: Words<typeof now> = {
  close: 'جمع کردن نگهبان ریسک',
  rail: (left: string): string => `نگهبان ریسک — ${left} از سقف ریسک امروز باقی است. برای باز کردن بزنید.`,
  railNone: 'نگهبان ریسک. برای باز کردن بزنید.',
  railUnknown: 'نگهبان ریسک — ریسک مصرف‌شدهٔ امروز نامعلوم است. برای باز کردن بزنید.',
  left: 'ریسک باقی‌مانده',
  trades: 'معامله',
  daily: 'افت روزانه',
  total: 'افت کل',
  of: 'از',
  unknownFigure: '؟',
  state: { near: 'نزدیک حد', edge: 'در لبهٔ حد', unknown: 'نامعلوم' },
  limitReached: 'سقف ضرر روزانهٔ امروز پر شد',
  stop: {
    R1: 'روز متوقف است — سقف ضرر روزانه',
    R6: (n: string, max: string): ReactNode => sentence('روز متوقف است — معامله ', ltr(n), ' از ', ltr(max)),
    R29: (mood: Mood): ReactNode => `روز متوقف است — حال ${shortMoodName(mood, 'fa')}`,
    R9: 'سفارش‌ها برداشته می‌شوند — ریسکشان از بودجهٔ باقی‌مانده بیشتر است',
    dayEnd: 'روز تمام شد',
  },
  faint: {
    watching: 'زیر نظر',
    starting: 'در حال شروع',
    notRunning: 'کار نمی‌کند',
    waiting: 'منتظر',
    idle: 'بیکار',
    otherAccount: 'حساب دیگر',
    open: 'نگهبان ریسک الان — برای دیدن همه بزنید',
    close: 'جمع کردن',
  },
}

export default words
