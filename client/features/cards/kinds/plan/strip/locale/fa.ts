import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §60, APPROVED 2026-10-14. «کپی همه» is his own wording (WRAP-1, 2026-10-14); «کپی شد» is §15's, approved; the
 * rest is PROPOSED, awaiting his ruling.
 */
const fa: Words<typeof en> = {
  legend: 'سفارش برای متاتریدر',
  copyPiece: (value: string): string => `کپی ${value}`,
  copyAll: 'کپی همه',
  copied: 'کپی شد',
  failed: 'کپی نشد — متن انتخاب شده است: Ctrl+C را بزنید.',
}

export default fa
