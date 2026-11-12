import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §119, PROPOSED — for the owner's ruling. A clock time is isolated, so the line runs right to left. */
const words: typeof en = {
  blocks: 'شکل پاراگراف',
  heading: 'عنوان',
  subheading: 'زیرعنوان',
  bullet: 'فهرست',
  number: 'فهرست شماره‌دار',
  quote: 'نقل‌قول',
  code: 'کد',
  rtl: 'راست‌به‌چپ',
  ltr: 'چپ‌به‌راست',
  full: 'تمام‌صفحه',
  saved: (time: string): ReactNode => sentence('ذخیرهٔ خودکار ', ltr(time)),
  failed: 'ذخیرهٔ خودکار نشد؛ دوباره تلاش می‌کند.',
  stopped: 'این یادداشت جای دیگری تغییر کرد؛ ذخیرهٔ خودکار ایستاد — متن شما در این مرورگر نگه داشته شده.',
  settings: {
    title: 'ذخیرهٔ خودکار یادداشت',
    note: 'یادداشتِ باز در ویرایشگر هر چند وقت یک‌بار ذخیره شود. تاریخچه فقط Ctrl+S و بستن را ثبت می‌کند.',
    every: 'هر',
    choices: { 15: '15 ثانیه', 30: '30 ثانیه', 60: '1 دقیقه', 120: '2 دقیقه' },
  },
}

export default words
