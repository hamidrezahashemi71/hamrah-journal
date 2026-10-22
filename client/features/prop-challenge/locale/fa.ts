import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §80 — **PROPOSED, for the owner's ruling** (PROP-2). His words, verbatim from his brief of
 * 2026-10-21: «مرحلهٔ 1 · هدف 10 % · رسیده 3.2 % · روزهای معاملاتی 4 از 5» and «حساب نقض شده — شبیه‌سازی: تا هفتهٔ
 * بعد معامله نه». «افت کل» is the strip's. Figures Latin and isolated; a percentage with a space before its sign.
 */
const fa: Words<typeof en> = {
  phase: { '1': 'مرحلهٔ 1', '2': 'مرحلهٔ 2', funded: 'فاند شده' },
  target: (pct: string): ReactNode => sentence('هدف ', ltr(`${pct} %`)),
  reached: (signedPct: string): ReactNode => sentence('رسیده ', ltr(`${signedPct} %`)),
  days: (n: string, min: string | null): ReactNode => (min === null ? sentence('روزهای معاملاتی ', ltr(n)) : sentence('روزهای معاملاتی ', ltr(n), ' از ', ltr(min))),
  total: (pct: string, limit: string): ReactNode => sentence('افت کل ', ltr(`${pct} %`), ' از ', ltr(`${limit} %`)),
  banner: 'حساب نقض شده — شبیه‌سازی: تا هفتهٔ بعد معامله نه',
  breachOf: { R30: 'افت روزانهٔ پراپ', R31: 'افت کل پراپ' },
  breachDetail: (what: string, day: string | null): string => (day === null ? `${what}، از بالانس بسته‌شده` : `${what}، روز بروکر ${day}`),
  hint: 'تغییر مرحله با شماست: مرحلهٔ تازه یعنی لاگین تازه — یک حساب تازه در ژورنال.',
}

export default fa
