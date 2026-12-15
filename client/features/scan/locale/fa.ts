import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §173 rows 2–3 — **APPROVED by the owner, 2026-12-15 15:10**, as the plan's §11 has them (the consent
 * line, version 1). §174 rows 1–2 (`refused`) — **PROPOSED**. The load and save errors are the Settings blocks' own, approved
 * (§150 row 19). «تصویر بازار» is the area's name, read from «افزونه‌ها»' words.
 */
const fa: Words<typeof en> = {
  switch: 'نوشتن تصویر بازار برای این حساب',
  line: (folder: string): ReactNode => sentence(
    'هر دقیقه، تا وقتی متاتریدر روی این حساب است، شمارهٔ حساب، موجودی، اکوئیتی و ریسک، پلن‌ها و پوزیشن‌های باز با پلی‌هایشان، معامله‌های امروز، سطح‌ها، سیگنال‌ها، تشخیص‌های روز، مکث یا پایان روز و اخبار، و کندل‌های M1 را در ',
    ltr(folder),
    ' می‌نویسد تا هر برنامه‌ای که شما بخواهید بخواند. بدون متن کارت، تصویر یا کلید. خاموش: فایل‌هایش «پایان‌یافته» علامت می‌خورند و پاک نمی‌شوند.',
  ),
  refused: {
    FOLDER: 'پوشه تغییر کرده — متن حالا پوشهٔ تازه را نام می‌برد. آن را بخوانید و دوباره روشن کنید.',
    NO_FOLDER: 'اکنون پوشه‌ای نیست که تصویر بازار در آن نوشته شود، پس روشن نمی‌شود.',
  },
  loadError: 'این تنظیمات خوانده نشد.',
  saveError: 'تنظیم ذخیره نشد — همان‌طور که بود ماند.',
}

export default fa
