import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §35, PROPOSED (23B-4). */
const fa: typeof en = {
  moved: (from: string, to: string, day: string): ReactNode =>
    sentence('ساعت متاتریدر از ', ltr(from), ' به ', ltr(to), ' تغییر کرد (بروکر ', ltr(day), '). هر معامله با ساعتِ تاریخ خودش جای‌گذاری می‌شود؛ کارت‌هایی که قبلاً نوشته شده‌اند زمانشان را نگه می‌دارند.'),
  dismiss: 'متوجه شدم',
}

export default fa
