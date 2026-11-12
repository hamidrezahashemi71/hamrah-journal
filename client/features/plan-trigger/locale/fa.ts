import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §121 — PROPOSED with the UX-8 plan (2026-11-12), for the owner's ruling. */
const fa: Words<typeof en> = {
  press: 'تریگر زد',
  stamped: (time: string): ReactNode => sentence('تریگر: ', ltr(time)),
  strip: (time: string, seconds: number): ReactNode => sentence('تریگر ', ltr(time), ' ثبت شد · ', ltr(String(seconds)), ' ثانیه'),
  undo: 'برگرداندن',
  dismiss: 'بستن',
  notStamped: 'تریگر ثبت نشد — دوباره بزنید.',
  notUndone: 'تریگر برنگشت: برای این پلن سفارش فرستاده شده است.',
}

export default fa
