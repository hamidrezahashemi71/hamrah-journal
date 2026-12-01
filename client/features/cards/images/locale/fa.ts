import type { ReactNode } from 'react'

import { sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` §6 (D-162). `پیست` by R6. */
const of = (index: number, count: number): string => `${String(index)} از ${String(count)}`

const fa = {
  drop: {
    hint: (keys: ReactNode): ReactNode => sentence('اسکرین‌شات را با ', keys, ' پیست کنید، یا اینجا رها کنید.'),
    add: 'افزودن تصویر',
    /** §68 — APPROVED 2026-10-18 (FIELD-1A, D-577). */
    paste: 'چسباندن تصویر',
    /** §145 — APPROVED 2026-11-23 (SHOT-1 part B, D-1082). */
    wait: 'منتظر عکس',
    waiting: 'منتظر عکس — هر جا تصویری کپی کنید؛ با برگشتن به ژورنال اینجا می‌نشیند. Esc لغو می‌کند.',
    /** §146 — APPROVED 2026-11-23 (SHOT-1 part A, D-1083). */
    window: 'از پنجره',
    windowTip: 'یک تصویر از پنجره‌ای که انتخاب می‌کنید. مرورگر هر بار می‌پرسد کدام پنجره؛ پنجرهٔ کوچک‌شده تصویری نمی‌دهد.',
    cropLabel: 'تصویر پنجره',
    crop: 'روی بخشی که می‌خواهید نگه دارید بکشید — Enter نگهش می‌دارد (اگر نکشید، کل تصویر). Esc لغو می‌کند.',
  },
  strip: {
    adding: 'در حال افزودن…',
    alt: (index: number, count: number): string => `اسکرین‌شات ${of(index, count)}`,
    earlier: (index: number, count: number): string => `انتقال اسکرین‌شات ${of(index, count)} به قبل`,
    later: (index: number, count: number): string => `انتقال اسکرین‌شات ${of(index, count)} به بعد`,
    remove: (index: number, count: number): string => `حذف اسکرین‌شات ${of(index, count)}`,
    /** UX-12 item 5 — §154, PROPOSED. */
    number: (at: number): string => `عکس ${String(at)}`,
    renumbered: 'ترتیب عکس‌ها عوض شد — «عکس N» در متن حالا یعنی عکسِ جای N.',
  },
  card: {
    open: (index: number, count: number): string => `باز کردن اسکرین‌شات ${of(index, count)}`,
  },
  viewer: {
    title: (index: number, count: number): string => `اسکرین‌شات ${of(index, count)}`,
    previous: 'قبلی',
    next: 'بعدی',
  },
  notice: {
    notAnImage: 'این تصویر نبود، پس چیزی اضافه نشد. فقط اسکرین‌شات — PNG، JPEG، WebP یا GIF.',
    stillSaving: 'کارت در حال ذخیره است، پس آن اسکرین‌شات اضافه نشد. بعد از ذخیره دوباره اضافه‌اش کنید.',
    stillAdding: 'یک اسکرین‌شات هنوز در حال افزودن است.',
    attach: 'آن تصویر پیوست نشد.',
    /** §68 — APPROVED 2026-10-18 (FIELD-1A, D-577). */
    clipboardDenied: 'دسترسی به کلیپ‌بورد داده نشد',
    /** §146 — APPROVED 2026-11-23 (SHOT-1 part A, D-1083). */
    noWindow: 'پنجره‌ای انتخاب نشد، پس چیزی اضافه نشد.',
    captureFailed: 'از آن پنجره تصویری نیامد — پنجرهٔ کوچک‌شده تصویری نمی‌دهد. چیزی اضافه نشد.',
  },
} satisfies Words<typeof en>

export default fa
