import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §127 — APPROVED by the owner, 2026-11-20 (PIN-1; Q2 the shorter line). */
const fa = {
  button: 'پنل پلن‌ها',
  heading: 'پلن‌های باز',
  none: 'پلن بازی نیست.',
  approximate: 'ارقام تقریبی — چیزی برای کپی نیست.',
  readFailed: 'پلن‌ها خوانده نشد — تا دوباره خوانده نشوند چیزی برای کپی نیست.',
  inMt5: 'در متاتریدر',
  notCopied: 'کپی نشد',
  openFailed: (why: string): string => `پنل باز نشد: ${why}`,
} satisfies Words<typeof en>

export default fa
