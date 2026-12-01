import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §155, PROPOSED — «سنجاق» is his word (2026-11-23 14:46). */
const words: typeof en = {
  tack: 'سنجاق به بالای روز',
  untack: 'برداشتن سنجاق',
  tacked: 'سنجاق‌شده‌ها',
  goTo: 'رفتن به کارت',
  full: (first: ReactNode, second: ReactNode): ReactNode =>
    sentence('در هر روز فقط دو کارت سنجاق می‌شود — اول سنجاق یکی را بردارید: ', first, ' و ', second),
  notBack: 'کارت برگشت، ولی سنجاقش نه — دو کارت دیگر این روز سنجاق شده‌اند.',
  saveError: 'سنجاق ذخیره نشد',
}

export default words
