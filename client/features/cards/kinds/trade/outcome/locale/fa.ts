import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §39 — **APPROVED by the owner, 2026-10-10**, two rows re-worded by his ruling: the label is
 * `جمع‌بندی معامله` (`نتیجه` is the `#result` kind's word), and the whole trade's net is `خالص کل معامله` — `نتیجهٔ خالص`
 * (§31) stays a single `#result`'s. Vocabulary: `ساعت بروکر` (§28), `حد ضرر هنگام بستن` and `حد ضرر اولیه` (§37).
 * Times, money and the R multiple stay Latin.
 *
 * `exitEfficiency` is §51's (EXIT-PRICE part 2): «بازدهی خروج» is the owner's own wording, from the session's brief.
 * MFE and MAE are not words here — he writes them in Latin, in both languages.
 */
const words: Words<typeof en> = {
  title: 'جمع‌بندی معامله',
  open: 'باز است، یا هنوز همگام نشده',
  closed: 'بسته شد، ساعت بروکر',
  noBrokerTime: 'بدون ساعت بروکر',
  net: 'خالص کل معامله',
  // §164 (UX-13A, approved 2026-12-05 11:36): «خالص» alone — his ruling's word for the compact row, where «خالص کل معامله» does not fit.
  compactNet: 'خالص',
  rNote: 'بدون حد ضرر اولیه',
  atClose: 'حد ضرر هنگام بستن',
  exitEfficiency: 'بازدهی خروج',
  // §53 (UX-5): the owner's own sentence, word for word from the session's brief. `Bid` stays Latin, as he wrote it.
  targetTouched: 'حد سود روی Bid لمس شد ولی پر نشد (اسپرد)',
}

export default words
