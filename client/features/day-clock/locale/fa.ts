import type { ReactNode } from 'react'

import { ltr, ltrPlain, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §167, APPROVED by the owner 2026-12-06 ~12:32, every row as proposed — the plan's §7 rows 1–8 (CLOCK-1, D-1167) and AMENDMENT A's rows 9–15 (D-1169). Rows 3 and the zone word are §83's and §87's, approved. */
const measured = (day: string): ReactNode => sentence('اندازه‌گیری ', ltr(day))

const words: Words<typeof en> = {
  caption: {
    broker: (broker: string): string => `ساعت ${broker}`,
    stored: (broker: string, day: string): ReactNode => sentence(`ساعت ${broker} · `, measured(day)),
    local: (zone: string): string => `ساعت ${zone}`,
    played: 'ساعت شبیه‌ساز',
  },
  measured,
  face: { analogue: 'عقربه‌ای', led: 'دیجیتال' },
  name: (caption: string, time: string, face: string | null): string =>
    `${caption} ${ltrPlain(time)}.${face === null ? '' : ` برای ساعت ${face} بزنید.`}`,
  hint: {
    measured: (offset: string, day: string): ReactNode => sentence('اختلاف ساعت بروکر ', ltr(offset), '، اندازه‌گیری روز بروکر ', ltr(day)),
    local: 'ساعت بروکر اینجا معلوم نیست — ساعت خودتان نشان داده می‌شود.',
    played: 'لحظهٔ بازی‌شدهٔ شبیه‌ساز.',
  },
  converter: {
    name: 'ساعت محلی ⇄ ساعت بروکر',
    local: 'محلی',
    broker: 'بروکر',
    nextDay: 'روز بعد',
    previousDay: 'روز قبل',
    clear: 'پاک کردن',
    unknown: 'اختلاف ساعت بروکر اینجا معلوم نیست — چیزی تبدیل نمی‌شود.',
  },
}

export default words
