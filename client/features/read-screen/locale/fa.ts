import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §110, APPROVED 2026-11-03; «2 کارت متصل» is his own (READ-1's brief). A count is isolated, so the line runs right to left. */
const words: typeof en = {
  attached: (count: number): ReactNode => sentence(ltr(String(count)), ' کارت متصل'),
  read: 'خواندن',
  bar: 'قالب کلمه‌های انتخاب‌شده',
  size: 'اندازه',
  small: 'کوچک',
  normal: 'عادی',
  large: 'بزرگ',
  tone: 'رنگ',
  amber: 'کهربایی',
  olive: 'زیتونی',
  rust: 'آجری',
  none: 'بی‌رنگ',
  bold: 'پررنگ',
  select: 'برای قالب‌بندی، کلمه‌هایی از متن را انتخاب کنید.',
  saveError: 'قالب ذخیره نشد',
  back: 'بازگشت به کارت',
  // UX-12 items 4 + 5 (§154, PROPOSED): «تصویر» → «عکس», the word he writes his references with.
  image: (at: number): string => `عکس ${String(at)}`,
  smaller: 'کوچک‌تر',
  normalSize: 'اندازهٔ عادی',
  fullScreen: 'تمام‌صفحه',
}

export default words
