import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §101 — PROPOSED with the UX-7 plan, approved with it 2026-10-31 (D-846). */
const fa = {
  show: 'نمایش توکن',
  hide: 'پنهان کردن توکن',
  copy: 'کپی توکن',
  copied: 'کپی شد',
  copyFailed: 'کپی نشد — مرورگر اجازه نداد.',
  revealFailed: (why: string): string => `توکن خوانده نشد: ${why}`,
  replace: 'توکن جدید',
} satisfies Words<typeof en>

export default fa
