import type { ReactNode } from 'react'

import { refusalParts, type BlockRefusal } from '../../../../shared/scan/plan-block-refusal.ts'
import { ltr, quoted, sentence } from '../../../app/locale/isolate.ts'
import { drawnPart } from './drawnPart.ts'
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
  // §188 (SCAN-2, D-1263) — APPROVED 2026-12-27; the two consent lines are version 1 each. `refused.FOLDER` is §174 row 1's sentence.
  doors: {
    paste: 'چسباندن پلن (Ctrl+V)',
    pasteLine: (): ReactNode => sentence(
      'با ', ltr('Ctrl+V'), ' در صفحهٔ امروز، اگر بلوک «', ltr('HAMRAH-PLAN'), '» کپی شده باشد، یک ', ltr('#plan'),
      ' تازه از روی آن پر می‌شود. حجمِ بلوک فقط می‌تواند حجمِ خودِ ژورنال را کم کند. هیچ چیزی ذخیره یا ارسال نمی‌شود — هر عدد را خودتان می‌بینید، ذخیره می‌کنید و «ارسال» را خودتان می‌زنید. متنی که از بیرون ژورنال می‌آید ممکن است اشتباه باشد.',
    ),
    files: 'پوشهٔ پلن آماده',
    filesLine: (folder: string): ReactNode => sentence(
      'ژورنال هر 5 ثانیه فایل‌های پلنی را که برنامه‌ای برای لاگین این حساب در ', ltr(folder),
      ' می‌نویسد می‌خواند و هر کدام را در صفحهٔ امروز به‌صورت یک ردیفِ آماده نشان می‌دهد. یک فشار پلن را ذخیره می‌کند و پنجرهٔ ارسال را باز می‌کند؛ تا آن‌جا تأیید نکنید چیزی ارسال نمی‌شود. حجمِ فایل فقط می‌تواند حجمِ خودِ ژورنال را کم کند. فایل‌ها هرگز تغییر نمی‌کنند یا پاک نمی‌شوند.',
    ),
    refused: {
      FOLDER: 'پوشه تغییر کرده — متن حالا پوشهٔ تازه را نام می‌برد. آن را بخوانید و دوباره روشن کنید.',
      NO_FOLDER: 'اکنون پوشه‌ای نیست که فایل‌های پلن از آن خوانده شود، پس روشن نمی‌شود.',
    },
  },
  // §189 C (SCAN-2, D-1267) — APPROVED 2026-12-27.
  paste: {
    said: {
      NONE: (): ReactNode => sentence('در کلیپ‌بورد بلوک «', ltr('HAMRAH-PLAN'), '» نیست'),
      NOT_TODAY: (): ReactNode => 'پلن چسبانده‌شده مال امروز است — صفحهٔ امروز را باز کنید.',
      NOT_READY: (): ReactNode => 'صفحه هنوز موجودی و نمادهای حساب را نخوانده است — چند لحظهٔ دیگر دوباره بچسبانید.',
      OPENED: (): ReactNode => 'بلوک خوانده شد — فرم پلنش باز است؛ چیزی ذخیره نشده.',
    },
    refused: (refusal: BlockRefusal): ReactNode => sentence('بلوک خوانده نشد — ', ...refusalParts(refusal, 'fa').map(drawnPart)),
  },
  // §190 (SCAN-2, D-1271) — APPROVED 2026-12-28; `tooFull` in his own wording.
  inbox: {
    title: 'پلن آماده از چت',
    inForm: 'باز کردن در فرم',
    aside: 'کنار گذاشتن',
    asideError: 'کنار گذاشته نشد — دوباره بزنید.',
    more: (count: string): ReactNode => sentence('و ', ltr(count), ' پلن دیگر'),
    facts: (play: string, expiry: string | null): ReactNode => sentence(ltr(play), ...(expiry === null ? [' · بدون انقضا'] : [' · انقضا ', ltr(expiry), ' بروکر'])),
    counts: (folder: string, ready: string, taken: string, refused: string): ReactNode => sentence('پوشه: ', ltr(folder), ' · امروز: ', ltr(ready), ' آماده، ', ltr(taken), ' گرفته‌شده، ', ltr(refused), ' ردشده'),
    newest: (file: string, refusal: string): ReactNode => sentence('آخرین ردشده: ', ltr(file), ' — ', quoted(refusal)),
    tooFull: 'پوشهٔ پلن آماده بیش از 500 فایل دارد، پس هیچ فایلی خوانده نمی‌شود — فایل‌های قدیمی را جابه‌جا کنید.',
    noClock: 'ساعت بروکر امروز هنوز سنجیده نشده، پس هنوز هیچ فایل پلنی خوانده نمی‌شود.',
    noLogin: 'این حساب هنوز لاگین متاتریدر ندارد، پس هیچ فایل پلنی مال آن نیست.',
  },
  loadError: 'این تنظیمات خوانده نشد.',
  saveError: 'تنظیم ذخیره نشد — همان‌طور که بود ماند.',
}

export default fa
