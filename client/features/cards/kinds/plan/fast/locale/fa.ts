import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §179 — PROPOSED, but «قبلی» / «بعدی» (§14b's lightbox) and the stop's sentence (§82, S1), which are approved. */
const fa: Words<typeof en> = {
  previous: 'قبلی',
  next: 'بعدی',
  enterPrice: 'قیمت را وارد کنید.',
  stopSide: 'حد ضرر سمت اشتباه ورود است.',
}

export default fa
