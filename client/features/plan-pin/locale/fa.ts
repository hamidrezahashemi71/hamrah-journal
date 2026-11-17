import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §127 — PROPOSED, for the owner's ruling (PIN-1). */
const fa = {
  button: 'پنل پلن‌ها',
  heading: 'پلن‌های باز',
  none: 'پلن بازی نیست.',
  approximate: 'فقط ارقام تقریبی، در متن پلن — چیزی برای کپی نیست.',
  readFailed: 'پلن‌ها خوانده نشد — تا دوباره خوانده نشوند چیزی برای کپی نیست.',
  inMt5: 'در متاتریدر',
  notCopied: 'کپی نشد',
  openFailed: (why: string): string => `پنل باز نشد: ${why}`,
} satisfies Words<typeof en>

export default fa
