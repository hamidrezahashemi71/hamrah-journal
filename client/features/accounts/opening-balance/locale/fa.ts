import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/** §34, PROPOSED (23B-5). */
const words: Words<typeof en> = {
  title: 'پیش از تغییر موجودی اولیه',
  cards: (hashtag: string): ReactNode => sentence('این کارت‌های ', ltr(hashtag), ' پیش از نخستین معاملهٔ شما هستند:'),
  card: (when: string, amount: string, ticket: string): ReactNode => sentence(ltr(when), ' — ', ltr(amount), ' (', ltr(ticket), ')'),
  sum: (sum: string, initial: string): ReactNode => sentence('روی هم ', ltr(sum), ' می‌شوند؛ موجودی اولیهٔ تازه ', ltr(initial), ' است.'),
  twice: 'دقیقاً با موجودی اولیهٔ تازه برابرند — پس این پول دو بار شمرده می‌شود: یک بار در موجودی اولیه و یک بار در این کارت‌ها. کارت‌ها را پاک کنید، یا موجودی اولیه را همان‌طور که بود نگه دارید.',
  save: 'با این حال ذخیره کن',
  back: 'بازگشت به فرم',
}

export default words
