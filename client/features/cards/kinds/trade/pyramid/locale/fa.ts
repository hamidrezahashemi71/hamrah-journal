import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../../../app/locale/isolate.ts'
import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §43 — **APPROVED by the owner, 2026-10-11** (5L-B's dialog), around the words he ruled before it: «پیرامید» (a pyramid),
 * «لِگ» (a leg), «افزایش حجم» (an add). «متاتریدر» and «معامله» are from approved sections. Figures stay Latin.
 */
const words: Words<typeof en> = {
  pyramid: 'پیرامید',
  pyramidHint: 'این معامله لِگِ کدام پیرامید است. همگام‌سازی آن را از متاتریدر پیشنهاد می‌دهد؛ اینجا می‌توانید درستش کنید.',
  own: 'این معامله شروع آن است',
  other: (time: string): string => `پیرامیدِ معاملهٔ ساعت ${time}`,
  kept: (ticket: string): string => `پیرامید ${ticket}`,
  leg: 'لِگ',
  legHint: '1 یعنی لِگ اول، 2 یعنی اولین افزایش حجم.',
  legError: 'شمارهٔ لِگ را عدد صحیح بین 1 و 99 وارد کنید، مثلاً 2.',
  line: (leg: string): ReactNode => sentence('پیرامید · لِگ ', ltr(leg)),
}

export default words
