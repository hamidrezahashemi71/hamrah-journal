import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner with the day-16 plan (`FARSI_COPY_REVIEW.md` §20). The broker's names, the server and the
 * account number stay Latin and are isolated (D-163).
 */
const fa = {
  title: 'متاتریدر',
  note: 'از ترمینال خوانده شده است. هیچ‌چیز از اینجا در ژورنال ثبت نمی‌شود.',
  refresh: 'خواندن دوباره',
  reading: 'در حال خواندن ترمینال…',
  absent: {
    connector: 'متاتریدر در دسترس نیست: رابط اجرا نشده است. ژورنال بدون آن هم همان‌طور کار می‌کند.',
    terminal: 'متاتریدر در دسترس نیست: ترمینال بسته است یا وارد حساب نشده است.',
  },
  unreadable: 'رابط به شکلی پاسخ داد که این برنامه نمی‌تواند بخواند؛ برای همین چیزی نمایش داده نمی‌شود.',
  account: (number: string, company: string, server: string, currency: string): ReactNode =>
    sentence('حساب ترمینال ', ltr(number), ' · ', ltr(company), ' · ', ltr(server), ' · ', ltr(currency)),
  mode: { DEMO: 'دمو', CONTEST: 'مسابقه', REAL: 'واقعی' },
  orders: { title: 'سفارش‌های در انتظار', empty: 'سفارش در انتظاری در ترمینال نیست.' },
  positions: { title: 'پوزیشن‌های باز', empty: 'پوزیشن بازی در ترمینال نیست.' },
  ticket: 'تیکت',
} satisfies Words<typeof en>

export default fa
