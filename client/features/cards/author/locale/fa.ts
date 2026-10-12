import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §50 — «نویسنده», «خودم» and the Latin `AI` are **the owner's choices (2026-10-12)**. The label
 * box's two rows were not asked: **PROPOSED**, his to correct.
 */
const fa: Words<typeof en> = {
  field: 'نویسنده',
  me: 'خودم',
  // The same in both languages on purpose (`parity.ts`, `SAME_IN_BOTH`): his ruling, and "Stays English" in the review.
  ai: 'AI',
  label: 'نام AI',
  labelHint: 'اختیاری — مثلاً Claude.',
}

export default fa
