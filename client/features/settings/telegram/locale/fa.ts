import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Telegram (5L-D part C) — `FARSI_COPY_REVIEW.md` §61, **APPROVED** 2026-10-14. «تست ارسال» is his own word (2026-10-14);
 * «نوتیفیکیشن ویندوز» and «نوتیفیکیشن تلفن» are §41/§42's. Tokens, ids and addresses stay Latin and isolated.
 */
const fa: Words<typeof en> = {
  title: 'تلگرام',
  intro: 'هشدارهای سطح‌هایی که انتخاب می‌کنید، کنار نوتیفیکیشن ویندوز و نوتیفیکیشن تلفن، از طرف همین ژورنال به تلگرام شما هم فرستاده می‌شوند. توکن ربات فقط روی همین کامپیوتر نگه داشته می‌شود — در هیچ بک‌آپ و هیچ خروجی‌ای نیست.',
  token: 'توکن ربات',
  tokenHint: 'از BotFather، مثل 123456789:AAH….',
  tokenSet: (last4: string): string => `توکن ثبت شده است (…${last4}). برای نگه داشتن همان، خانه را خالی بگذارید.`,
  tokenError: 'توکن را همان‌طور که BotFather داده وارد کنید، مثل 123456789:AAH….',
  chatId: 'شناسهٔ چت',
  chatIdHint: 'چت خودتان با ربات، مثل 123456789 — یا @channel.',
  chatIdError: 'عددی مثل 123456789 یا @channel وارد کنید.',
  proxy: 'پراکسی (اختیاری)',
  proxyHint: 'یک پراکسی HTTP، مثل http://127.0.0.1:10809. خالی یعنی بدون پراکسی.',
  proxyError: 'نشانی‌ای مثل http://127.0.0.1:10809 وارد کنید، بدون نام کاربری یا رمز.',
  levels: 'این سطح‌ها فرستاده شوند',
  level: { 1: 'سطح 1 — خط‌های صفحهٔ روز', 2: 'سطح 2 — هشدارها', 3: 'سطح 3 — حدهای سخت' },
  // §64 — «زبان پیام‌ها» and «زبان فعلی اپ» are his own words (WRAP-2, 2026-10-14).
  language: 'زبان پیام‌ها',
  appLanguage: 'زبان فعلی اپ',
  save: 'ذخیره',
  saving: 'در حال ذخیره…',
  saved: 'ذخیره شد.',
  saveError: 'تنظیمات ذخیره نشد.',
  needsToken: 'اول توکن ربات را وارد کنید.',
  test: 'تست ارسال',
  testing: 'در حال ارسال…',
  testSent: 'فرستاده شد. تلگرام را ببینید.',
  testFailed: (error: string): ReactNode => sentence('فرستاده نشد: ', ltr(error), '.'),
  remove: 'خاموش کردن تلگرام',
  removed: 'تلگرام خاموش است: توکن از این کامپیوتر پاک شد.',
  loadError: 'تنظیمات تلگرام خوانده نشد.',
}

export default fa
