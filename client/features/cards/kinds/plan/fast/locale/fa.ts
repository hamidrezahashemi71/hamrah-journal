import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §179 and §181 — APPROVED 2026-12-25; approved before them: «قبلی» / «بعدی» (§14b's lightbox) and the stop's sentence (§82, S1), the send's and the checking's (the send dialog's own). */
const fa: Words<typeof en> = {
  previous: 'قبلی',
  next: 'بعدی',
  enterPrice: 'قیمت را وارد کنید.',
  stopSide: 'حد ضرر سمت اشتباه ورود است.',
  send: 'ارسال به متاتریدر',
  checking: 'بررسی شرط‌ها…',
  optional: 'اختیاری',
  fromNow: 'از الان',
  notOpened: 'پلن ذخیره شد، ولی پنجره‌ی ارسال باز نشد — روی کارت آن «متاتریدر» را بزنید.',
}

export default fa
