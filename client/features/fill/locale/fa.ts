import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * **PROPOSED, awaiting the owner's ruling** — `FARSI_COPY_REVIEW.md` §22. Written after §1–§20's review,
 * so under the standing rule it goes on that list rather than being treated as settled. §21's twelve
 * (day 17) are still unapproved too. **Correct anything in §22 and this file follows.**
 *
 * **One of §22's questions is settled**: question 2, `ابزار` vs `نماد` for "instrument", ruled `نماد` on
 * 2026-10-06 and applied to `unknownSymbol` below (D-267). The rest of §22 still awaits him.
 *
 * Vocabulary reused rather than reinvented: `متاتریدر`, `ترمینال`, `حساب`, `تیکت` from §20's terminal page;
 * `پلن` is the hashtag `#plan` and stays Latin wherever the tag itself is shown.
 *
 * Every figure — account numbers, symbols, price scales — stays Latin and is isolated with `ltr` (D-163),
 * because a broker's symbol read backwards is a different symbol.
 */
const fa = {
  open: 'پر کردن از متاتریدر',
  title: 'پر کردن پلن از متاتریدر',
  close: 'بستن',
  refresh: 'خواندن دوباره',
  reading: 'در حال خواندن ترمینال…',

  fill: 'پر کردن پلن',
  empty: 'چیزی برای پر کردن در ترمینال نیست: نه سفارش در انتظاری هست و نه پوزیشن بازی.',

  accountMismatch: (journalNumber: string, terminalNumber: string): ReactNode =>
    sentence(
      'این حساب ژورنال، حساب ',
      ltr(journalNumber),
      ' است. ترمینال با حساب ',
      ltr(terminalNumber),
      ' وارد شده است، پس هیچ‌چیز از اینجا در آن ثبت نمی‌شود. اگر بروکرتان را عوض کرده‌اید، حساب را باز کنید و شمارهٔ حساب متاتریدرش را تغییر دهید.',
    ),

  bind: {
    question: (accountName: string, company: string, terminalNumber: string): ReactNode =>
      sentence(
        '«',
        accountName,
        '» به حساب ',
        ltr(terminalNumber),
        ' در ',
        ltr(company),
        ' وصل شود؟ پلن‌هایی که از ترمینال پر می‌شوند با همین حساب سنجیده می‌شوند.',
      ),
    confirm: 'وصل کردن این حساب',
    cancel: 'فعلاً نه',
    failed: 'این حساب وصل نشد، پس چیزی پر نشد.',
  },

  /**
   * `نماد`, not `ابزار` — **§22's question 2, settled by the owner on 2026-10-06** along with §23, which
   * had quietly picked `نماد` for the same word (D-267). Both screens now say it the same way.
   */
  unknownSymbol: (symbol: string): ReactNode =>
    sentence(ltr(symbol), ' در این ژورنال نمادی نیست، پس قیمت‌هایش خوانده نمی‌شود. چیزی پر نشد.'),

  scaleMismatch: (symbol: string, terminalScale: string, journalScale: string): ReactNode =>
    sentence(
      'ترمینال قیمت ',
      ltr(symbol),
      ' را با مقیاس ',
      ltr(terminalScale),
      ' می‌دهد و این ژورنال از ',
      ltr(journalScale),
      ' استفاده می‌کند. پر کردنش همهٔ قیمت‌ها را به همان اندازه غلط می‌کند، پس چیزی پر نشد.',
    ),

  note: 'عددها از ترمینال می‌آیند. تایم‌فریم، دلیل شما و زمان را خودتان می‌نویسید.',
} satisfies Words<typeof en>

export default fa
