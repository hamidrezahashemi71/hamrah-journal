import type en from './en.ts'
import type { Words } from './words.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` §1 (12b-2); the tab carries the name only (R7). */
const fa = {
  title: 'همراه',
  /** UX-10A — §129، پیشنهادی. */
  back: 'بازگشت',
  notFound: {
    title: 'پیدا نشد',
    body: 'این نشانی به جایی در این ژورنال نمی‌رسد.',
  },
  /** UX-1 — §36، پیشنهادی. */
  nav: {
    label: 'منوی ژورنال',
    account: 'حساب',
    journal: 'ژورنال',
    calculatorNeedsAccount: 'برای محاسبهٔ حجم با موجودی یک حساب، اول ژورنال آن حساب را باز کنید.',
    tools: 'ابزارها', // UX-11 item 24 — §143, APPROVED 2026-11-22
    /** UX-3 — §46، پیشنهادی. */
    hide: 'پنهان کردن نوار کناری',
    show: 'نمایش نوار کناری',
  },
} satisfies Words<typeof en>

export default fa
