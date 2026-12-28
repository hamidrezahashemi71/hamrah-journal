import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §136 (UX-11A2, D-1037) — APPROVED by the owner, 2026-11-20. «دستی گذاشتم» is his word; times stay Latin. */
const fa: Words<typeof en> = {
  hold: 'دستی گذاشتم',
  holdName: 'این پلن را دستی در متاتریدر گذاشتم — باز بماند',
  held: (time: string): ReactNode => sentence('دستی در متاتریدر گذاشته شد · ', time, ' — تا پایان روز معاملاتی باز می‌ماند'),
  release: 'برداشتن',
  releaseName: 'دوباره خودش بسته شود',
  // FARSI_COPY_REVIEW §191 C1, C2 (D-1276) — PROPOSED.
  standing: (time: string): ReactNode => sentence('دستی در متاتریدر گذاشته شد · ', time),
  standingReleaseName: 'این نشان برداشته شود — سفارش خودم دیگر در متاتریدر نیست',
}

export default fa
