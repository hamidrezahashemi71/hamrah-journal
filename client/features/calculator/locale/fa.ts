import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §7 (D-162). The title is the toolbar button's. The last three are
 * §56, APPROVED by the owner 2026-10-13, as written.
 */
const fa = {
  title: 'محاسبهٔ حجم',
  note: 'چیزی اینجا ذخیره نمی‌شود. با بستن پاک می‌شود.',
  accountSize: 'اندازهٔ حساب',
  ofAccount: 'از حساب',
  accountSizeError: 'اندازهٔ حساب را به مبلغی بیشتر از صفر وارد کنید، مثلاً 10000.00.',
  toPlan: 'ساخت پلن از این محاسبه',
  toPlanNeeds: 'اول نماد، ورود، حد ضرر و حجم را وارد کنید.',
  planSaved: 'پلن ذخیره شد. می‌توانید سناریوی دیگری حساب کنید.',
  // §56, APPROVED 2026-10-13 — «(2 ثانیه پیش)» is his answer. `Bid` and `Ask` stay Latin, as §53's «روی Bid» does.
  quote: (bid: string, ask: string, age: string): ReactNode =>
    sentence('متاتریدر: ', ltr(`Bid ${bid}`), ' · ', ltr(`Ask ${ask}`), ' (', ltr(age), ' ثانیه پیش).'),
  quoteAbove: (difference: string, side: string): ReactNode => sentence('ورود شما ', ltr(difference), ' بالاتر از ', ltr(side), ' است.'),
  quoteBelow: (difference: string, side: string): ReactNode => sentence('ورود شما ', ltr(difference), ' پایین‌تر از ', ltr(side), ' است.'),
  quoteEqual: (side: string): ReactNode => sentence('ورود شما برابر ', ltr(side), ' است.'),
  // §58, APPROVED 2026-10-13 — «از متاتریدر» is his own wording; the buttons' accessible name approved as proposed.
  entryFromMetaTrader: 'از متاتریدر',
  entryFrom: (side: string): string => `گذاشتن ${side} در ورود`,
} satisfies Words<typeof en>

export default fa
