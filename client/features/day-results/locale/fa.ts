import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §165 — **APPROVED AS PROPOSED by the owner 2026-12-05 16:47** (DAY-STATS-1 C2 + C3, BATCH 6
 * session 3; the plan's §6, every string at once).
 * His words reused: «کارنامهٔ روز» and «طبق پلن» (his, the block of 2026-11-25), «برد» / «باخت» / «میانگین برد» /
 * «میانگین باخت» («آمار»'s §123), «سربه‌سر» (§14), «خالص» (the review's), «تا حدی» (HOUG-1's), «پله» / «پیرامید» (§43, §69),
 * «جمع کردن» (§75), «خرید» / «فروش» (the app's). Figures Latin and isolated (`ltr`, D-1157).
 */
const words: Words<typeof en> = {
  title: 'کارنامهٔ روز',
  close: 'جمع کردن کارنامهٔ روز',
  rail: (r: string): string => `کارنامهٔ روز — خالص ${r}. برای باز کردن بزنید.`,
  railPartial: (n: string, of: string): string => `کارنامهٔ روز — R برای ${n} از ${of}. برای باز کردن بزنید.`,
  railNone: 'کارنامهٔ روز. برای باز کردن بزنید.',
  trades: (n: ReactNode): ReactNode => sentence(n, ' معامله'),
  ideas: (n: ReactNode): ReactNode => sentence(n, ' ایده'),
  ideasHint: 'پله‌های یک پیرامید یک ایده‌اند',
  open: (n: ReactNode): ReactNode => sentence(n, ' باز'),
  wins: (n: ReactNode): ReactNode => sentence(n, ' برد'),
  losses: (n: ReactNode): ReactNode => sentence(n, ' باخت'),
  flat: (n: ReactNode): ReactNode => sentence(n, ' سربه‌سر'),
  flatHint: 'خالص دقیقاً صفر',
  net: 'خالص',
  rOf: (n: ReactNode, of: ReactNode): ReactNode => sentence('R برای ', n, ' از ', of),
  noR: 'بدون R',
  avgWin: 'میانگین برد',
  avgLoss: 'میانگین باخت',
  avgOf: (n: ReactNode, of: ReactNode): ReactNode => sentence(n, ' از ', of),
  balance: 'بالانس',
  changeHint: 'سود یا زیان روز نسبت به بالانس شروع روز — واریز و برداشت در آن نیست',
  againstStart: 'نسبت به شروع روز',
  movedOtherwise: 'تغییر بالانس با خالص معامله‌های روز فرق دارد — بستن در روزی دیگر، نتیجهٔ بدون معامله، واریز و برداشت، یا هزینهٔ معاملهٔ باز',
  adherence: (yes: ReactNode, of: ReactNode): ReactNode => sentence('طبق پلن ', yes, ' از ', of),
  partly: (n: ReactNode): ReactNode => sentence(n, ' تا حدی'),
  unanswered: (n: ReactNode): ReactNode => sentence(n, ' بی‌پاسخ'),
  best: 'بهترین معامله',
  bestGo: (side: string | null, time: string): string => (side === null ? `رفتن به معاملهٔ ${time}` : `رفتن به معاملهٔ ${side} ${time}`),
  side: { LONG: 'خرید', SHORT: 'فروش' },
  none: 'در این روز معامله‌ای ثبت نشد.',
  loadError: 'کارنامهٔ روز خوانده نشد.',
}

export default words
