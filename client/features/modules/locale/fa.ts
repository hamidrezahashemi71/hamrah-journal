import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §140 (MOD-1) — **APPROVED by the owner, 2026-11-21** (Q1 the English "Add-ons"; Q2 the
 * headings «تماس با» · «نیاز به» and Q3 «خواندن متاتریدر» · «پرپ بازار», as written). His word: «افزونه‌ها». The
 * app's own words kept: «اجراکنندهٔ پلن» and «در متاتریدر روشن نیست» (§95), «ثبت‌کننده» (§99), «نگهبان», «گفت‌وگو»,
 * «شبیه‌ساز», «منتور».
 */
const fa: Words<typeof en> = {
  title: 'افزونه‌ها',
  // §173 row 5 — APPROVED by the owner 2026-12-15 15:10, as the SCAN-1 plan's §11 has it (it replaced §140's intro).
  intro: 'همهٔ بخش‌های اپ: با چه چیزی بیرون از این رایانه تماس می‌گیرد، به چه برنامه‌ای نیاز دارد و نسخه‌ای که ژورنال می‌بیند. «تصویر بازار» برای هر حساب در تنظیمات ← حساب روشن می‌شود؛ بقیهٔ بخش‌ها جزء هستهٔ اپ‌اند.',
  planDoors: 'پلن از چت', // §188 — PROPOSED
  columns: { area: 'بخش', contacts: 'تماس با', needs: 'نیاز به', seen: 'نسخهٔ دیده‌شده' },
  nothing: 'هیچ چیز بیرون از این رایانه',
  notes: {
    telegram: 'از راه پراکسی شما، اگر تنظیم شده باشد.',
    risk: 'هشدارهایش از راه پوش خود متاتریدر (ثبت‌کننده) به گوشی شما می‌رسد.',
  },
  none: 'هیچ',
  minimum: (version: string): ReactNode => sentence(ltr(version), ' یا بالاتر'),
  seen: {
    version: (version: string, login: string): ReactNode => ltr(`${version} · ${login}`),
    notRunning: (login: string): ReactNode => sentence('در متاتریدر روی ', ltr(login), ' روشن نیست'),
    noLogin: 'این حساب لاگین متاتریدر ندارد',
    noAccount: 'حسابی نیست',
    reading: 'در حال خواندن…',
    failed: 'خوانده نشد',
    reportsNone: 'نسخه‌ای اعلام نمی‌کند',
    notRead: 'ژورنال آن را نمی‌خواند',
  },
  areas: {
    journal: { name: 'ژورنال' },
    stats: { name: 'آمار' },
    risk: { name: 'قوانین ریسک و نگهبان' },
    metatrader: { name: 'خواندن متاتریدر' },
    backup: { name: 'پشتیبان و خروجی' },
    settings: { name: 'تنظیمات، ظاهر و زبان' },
    reminders: { name: 'یادآورها، فهرست انتظار، هشدار قیمت' },
    executor: { name: 'اجراکنندهٔ پلن' },
    'chart-lines': { name: 'خط‌های پلن روی چارت' },
    prep: { name: 'پرپ بازار' },
    signals: { name: 'سیگنال‌های سایه' },
    ai: { name: 'گفت‌وگو (هوش مصنوعی)' },
    telegram: { name: 'تلگرام' },
    mentor: { name: 'منتور' },
    sim: { name: 'شبیه‌ساز' },
    breakouts: { name: 'شکست‌ها' },
    scan: { name: 'تصویر بازار' },
    'lang-fa': { name: 'فارسی' },
  },
}

export default fa
