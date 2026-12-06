import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type live from './sign-en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §166 rows 2–4 — **APPROVED by the owner, 2026-12-06 09:50, every row as proposed** (UX-13 item 3, BATCH 7 session 1; the plan's §6). «آخرین خواندن» and
 * «متاتریدر جواب نمی‌دهد» are §161's, approved; «نامعلوم» §40's. The time Latin and isolated.
 */
const words: Words<typeof live> = {
  open: (time: string) => sentence('در متاتریدر باز است — آخرین خواندن ', ltr(time)),
  unknown: (time: string | null) => (time === null ? 'وضعیتش در متاتریدر الان نامعلوم است' : sentence('وضعیتش در متاتریدر الان نامعلوم است — آخرین خواندن ', ltr(time))),
  silent: 'متاتریدر جواب نمی‌دهد — وضعیتش نامعلوم است',
}

export default words
