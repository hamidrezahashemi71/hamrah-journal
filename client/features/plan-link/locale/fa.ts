import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §45 — **APPROVED by the owner, 2026-10-11** (5L-B-fix's dialog): «وصل» for *link*, and
 * «دیگر عوض نمی‌شود». «پلنی که از آن آمده» is the day sync's (§29). Hashtags and times stay Latin and isolated.
 */
const words: Words<typeof en> = {
  propose: (hashtag: string, time: string): ReactNode => sentence('وصل کردن به ', ltr(hashtag), ' ساعت ', ltr(time), ' خودتان'),
  label: 'پلنی که از آن آمده',
  link: 'وصل کن',
  hint: 'بعد از انتخاب، دیگر عوض نمی‌شود.',
  linked: (hashtag: string, time: string): ReactNode => sentence('از ', ltr(hashtag), ' ساعت ', ltr(time), ' خودتان'),
}

export default words
