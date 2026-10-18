import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * «هشدار قیمت» (5L-D part B) — `FARSI_COPY_REVIEW.md` §61, **APPROVED** 2026-10-14 (the short directions, Q3). His own words, 2026-10-14: «هشدار قیمت»,
 * «فعال شد», «چندروزه». «ساعت بروکر» and «روز بروکر» are §40's; Bid and Ask stay Latin, as on the calculator (§55).
 */
const words: Words<typeof en> = {
  open: 'هشدار قیمت',
  title: 'هشدار قیمت',
  symbol: 'نماد',
  price: 'قیمت',
  priceHint: (decimals: string): string => `با ${decimals} رقم اعشار خود این نماد، همان‌طور که متاتریدر نشان می‌دهد.`,
  priceError: 'قیمت را مثل 3358.40 و با رقم‌های اعشار همین نماد وارد کنید.',
  direction: 'وقتی هشدار بده که قیمت',
  up: 'از پایین',
  down: 'از بالا',
  either: 'هر دو طرف',
  /** Q3: the Bid/Ask rule moves to the tooltip of each choice. */
  rule: {
    up: 'وقتی Ask به این قیمت یا بالاتر برسد (Ask ≥).',
    down: 'وقتی Bid به این قیمت یا پایین‌تر برسد (Bid ≤).',
    either: 'سمتش از قیمتِ لحظهٔ گذاشتن معلوم می‌شود: اگر قیمت زیر آن است Ask ≥، اگر بالای آن است Bid ≤.',
  },
  note: 'یادداشت',
  noteHint: 'اختیاری، حداکثر 60 نویسه.',
  multiDay: 'چندروزه',
  multiDayHint: 'وگرنه با پایان روز بروکر منقضی می‌شود.',
  fromCard: 'از همین کارت گذاشته می‌شود و به آن وصل است.',
  save: 'گذاشتن هشدار',
  saving: 'در حال گذاشتن…',
  saveError: 'هشدار گذاشته نشد.',
  refused: {
    'already-above': 'Ask همین حالا روی این قیمت یا بالاتر از آن است.',
    'already-below': 'Bid همین حالا روی این قیمت یا پایین‌تر از آن است.',
    'at-level': 'قیمت همین حالا روی این سطح است.',
    'unknown-symbol': 'این حساب مشخصات این نماد را ثبت نکرده است.',
    'bad-price': 'قیمت را مثل 3358.40 و با رقم‌های اعشار همین نماد وارد کنید.',
    'no-clock': 'ساعت بروکر هنوز برای این حساب سنجیده نشده است: اول یک روز را از متاتریدر همگام کنید.',
    'not-armable': 'این هشدار همین حالا فعال است.',
    /** §68 — APPROVED 2026-10-18 (FIELD-1A, D-575). */
    'not-expirable': 'این هشدار دیگر فعال نیست.',
  },
  list: 'هشدارهای قیمت',
  noSymbols: 'این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده، پس هشدار قیمت نمی‌شود گذاشت.',
  state: {
    armed: 'فعال',
    fired: (at: string, price: string): ReactNode => sentence('فعال شد ', ltr(at), ' روی ', ltr(price)),
    /** §68 — APPROVED 2026-10-18 (FIELD-1A, D-575): was «منقضی» (§61). */
    expired: 'منقضی‌شده',
  },
  multiDayMark: 'چندروزه',
  rearm: 'فعال‌سازی دوباره',
  remove: 'حذف',
  removeTitle: 'این هشدار قیمت حذف شود؟',
  removeBody: (what: string): ReactNode => sentence('هشدار روی ', ltr(what), ' حذف می‌شود. هشدارهایی که قبلاً داده، در فهرست هشدارهای روز می‌مانند.'),
  removeError: 'هشدار حذف نشد.',
  rearmError: 'هشدار دوباره فعال نشد.',
  /** §68 — APPROVED 2026-10-18 (FIELD-1A, D-575). */
  expire: 'منقضی کردن',
  expireError: 'هشدار منقضی نشد.',
}

export default words
