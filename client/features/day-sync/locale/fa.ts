import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * **PROPOSED, awaiting the owner's ruling** — `FARSI_COPY_REVIEW.md` §29 (day 23A-2). **Correct anything in §29
 * and this file follows.** Vocabulary reused from approved sections: `متاتریدر`, `ترمینال`, `پلن` (§20, §22),
 * `معامله` (the brief's glossary), `خواندن دوباره`, `بستن`. Tickets, times and symbols stay Latin and isolated.
 */
const fa: Words<typeof en> = {
  open: 'همگام‌سازی این روز',
  title: 'همگام‌سازی این روز با متاتریدر',
  close: 'بستن',
  refresh: 'خواندن دوباره',
  reading: 'در حال خواندن ترمینال…',
  note: 'تا تأیید نکنید چیزی نوشته نمی‌شود. یادداشت، تایم‌فریم و تصویرها را خودتان اضافه می‌کنید.',

  write: (count: number) => `نوشتن ${String(count)} کارت`,
  writing: 'در حال نوشتن…',
  nothingToWrite: 'در این روز چیز تازه‌ای نیست: ژورنال همهٔ آنچه متاتریدر نشان می‌دهد را دارد.',
  written: (count: number) => `${String(count)} کارت نوشته شد.`,

  fromPlan: 'از پلن خودش',
  twin: (time: string): ReactNode =>
    sentence('معامله‌ای که ساعت ', ltr(time), ' نوشته‌اید شاید همین معامله باشد — تیک نخورده تا دوبار نوشته نشود.'),
  synced: (count: number) => `از قبل در ژورنال: ${String(count)}.`,
  notYet: (orders: number, closes: number) =>
    `هنوز همگام نشده: ${String(orders)} سفارش لغوشده یا منقضی، ${String(closes)} معاملهٔ بسته‌شدن.`,

  noEntry: (ticket: string): ReactNode =>
    sentence(ltr(ticket), ' قیمت ورود ندارد (قیمت سفارش استاپ‌لیمیت خوانده نمی‌شود)، پس پلنی برایش نوشته نمی‌شود.'),
  orderUnreadable: (ticket: string, symbol: string): ReactNode =>
    sentence(ltr(ticket), ': ترمینال نماد ', ltr(symbol), ' را توصیف نمی‌کند، پس قیمت‌گذاری نمی‌شود.'),
  orderUnconvertible: (ticket: string, detail: string): ReactNode =>
    sentence(ltr(ticket), ' دقیق خوانده نشد: ', ltr(detail)),

  clockRefused: 'ساعت بروکر سنجیده نشد، پس معلوم نیست هر معامله مال کدام روز است و چیزی همگام نمی‌شود. وقتی بازار باز است دوباره بخوانید؛ یک معامله را هنوز می‌توان از پنل کناری پر کرد.',
  bindingRefused: 'این حساب ژورنال به حساب ترمینال وصل نیست. اول از «پر کردن از متاتریدر» وصلش کنید.',
  changed: 'متاتریدر یا ژورنال از این پیش‌نمایش به بعد تغییر کرده است. این نسخهٔ تازه است — بررسی کنید و دوباره تأیید کنید.',
}

export default fa
