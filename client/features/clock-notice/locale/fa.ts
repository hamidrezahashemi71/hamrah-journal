import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §35 — the sentence is the owner's own (ruling, 2026-10-08, 23B-5), replacing «جای‌گذاری می‌شود». «متوجه شدم» PROPOSED. */
const fa: typeof en = {
  moved: (from: string, to: string, day: string): ReactNode =>
    sentence('ساعت متاتریدر از ', ltr(from), ' به ', ltr(to), ' تغییر کرد (بروکر ', ltr(day), '). هر معامله با ساعتِ همان تاریخ، در روز درستش ثبت می‌شود؛ کارت‌های قبلی زمانشان را نگه می‌دارند.'),
  dismiss: 'متوجه شدم',
}

export default fa
