import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../../../app/locale/isolate.ts'
import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §189 B — APPROVED 2026-12-27; B4 in his own wording. */
const fa: Words<typeof en> = {
  from: 'این عددها از بلوکِ چت آمده‌اند — پیش از ذخیره یکی‌یکی ببینید.',
  age: {
    fresh: (minutes: string): ReactNode => sentence('از خواندنِ بازارِ ', ltr(minutes), ' دقیقه پیش ساخته شده.'),
    stale: (minutes: string, limit: string): ReactNode => sentence(
      'از خواندنِ بازارِ ', ltr(minutes), ' دقیقه پیش ساخته شده — از ', ltr(limit), ' دقیقه کهنه‌تر است. پیش از ذخیره قیمت را با بازار بسنجید.',
    ),
    unknown: 'زمان خواندن بازار معلوم نیست.',
  },
  lots: {
    line: (block: string, journal: string, which: string): ReactNode => sentence('بلوک ', ltr(block), ' · ژورنال ', ltr(journal), ' · اعمال‌شده: ', which),
    applied: { BLOCK: 'بلوک', JOURNAL: 'ژورنال (کمتر)', HIS: 'عدد خودتان', NONE: 'هیچ‌کدام' },
    oneTarget: (target: string): ReactNode => sentence('حجم برای دو نیمه کم است — یک هدف (', ltr(target), ' به کار نرفت)'),
  },
  expiryMoved: 'انقضای بلوک برای روزِ قبلِ بروکر بود — زمان تازه بنویسید یا آن را خالی کنید.',
  // §190 (D-1271) — APPROVED 2026-12-28.
  expiryPassed: 'زمان انقضای بلوک گذشته است. پلن هنوز ذخیره می‌شود — پیش از ارسال زمان تازه بنویسید.',
  fileTaken: 'پلنِ این فایل قبلاً ذخیره شده و چیز دیگری ذخیره نشد — کارتش را در صفحهٔ روز ببینید.',
  fileGone: 'این فایل پلن دیگر روی این حساب آماده نیست — چیزی ذخیره نشد.',
}

export default fa
