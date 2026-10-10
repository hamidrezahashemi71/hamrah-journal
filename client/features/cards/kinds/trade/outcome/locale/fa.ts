import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §39 — **PROPOSED (UX-2), awaiting the owner's ruling.** Vocabulary from approved sections:
 * `ساعت بروکر` (§28), `نتیجهٔ خالص` (§31), `حد ضرر هنگام بستن` and `حد ضرر اولیه` (§37, themselves proposed).
 * Times, money and the R multiple stay Latin.
 */
const words: Words<typeof en> = {
  title: 'نتیجهٔ معامله',
  open: 'باز است، یا هنوز همگام نشده',
  closed: 'بسته شد، ساعت بروکر',
  noBrokerTime: 'بدون ساعت بروکر',
  net: 'نتیجهٔ خالص',
  rNote: 'بدون حد ضرر اولیه',
  atClose: 'حد ضرر هنگام بستن',
}

export default words
