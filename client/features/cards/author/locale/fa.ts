import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §50 — «نویسنده», «خودم» and the Latin `AI` are **the owner's choices (2026-10-12)**. «نام AI»
 * was not asked then and is still PROPOSED; the five rows under it are §54's (SET-1).
 */
const fa: Words<typeof en> = {
  field: 'نویسنده',
  me: 'خودم',
  // The same in both languages on purpose (`parity.ts`, `SAME_IN_BOTH`): his ruling, and "Stays English" in the review.
  ai: 'AI',
  label: 'نام AI',
  unnamed: 'بدون نام',
  addNew: 'افزودن نام تازه…',
  newName: 'نام AI تازه',
  add: 'افزودن',
  addError: 'نام اضافه نشد.',
}

export default fa
