import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../../../app/locale/isolate.ts'
import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §48 — its seven questions **RULED by the owner, 2026-10-11**: «بدون ستاپ (به تشخیص خودم)»,
 * checklist lines that read for a long and a short alike, R17 as one list (the live guard's locale), «تا حدی»,
 * «بیش‌معامله‌گری» for overtrading, and the two blanks as proposed. The rows he was not asked about are still PROPOSED. Reused: «ستاپ» (§43), «پلن», «حد ضرر», «ساعت‌های مجاز» (§41), «افزایش حجم» and «پله» (§43, «لِگ» until §69); «بله» / «نه» are
 * his checklist's own. Setup names, `M15`, `EGAP`, `FVG`, `Follow-through`, rule ids and figures stay Latin.
 */
const words: Words<typeof en> = {
  setup: {
    label: 'پلی', // §124 Q1, APPROVED 2026-11-20: «پلی» everywhere
    blank: 'انتخاب نشده',
    inherited: 'از پلهٔ 1',
  },
  checklist: { title: 'چک‌لیست ورود' },
  answer: { YES: 'بله', NO: 'نه', PARTLY: 'تا حدی', blank: 'پاسخ داده نشده' },
  adherence: { label: 'طبق پلنم عمل کردم؟' },
  mistakes: { label: 'اشتباه‌ها' },
  mistake: {
    ENTERED_EARLY: 'ورود زودهنگام',
    CHASED: 'ورود با تعقیب قیمت', // SMB7-A: his brief's words (§113)
    NO_STOP: 'بدون حد ضرر، یا حد ضرر دیرهنگام',
    MOVED_STOP: 'دور کردن حد ضرر',
    EXITED_EARLY: 'خروج زودهنگام', // SMB7-A: his brief's words (§113)
    IGNORED_EXIT_PLAN: 'نادیده گرفتن برنامهٔ خروج',
    OVERSIZED: 'حجم بیش از حد',
    REVENGE: 'معاملهٔ انتقامی / بیش‌معامله‌گری',
    OUTSIDE_HOURS: 'بیرون از ساعت‌های مجاز',
    IGNORED_NEWS: 'نادیده گرفتن خبر',
    ADDED_TO_LOSER: 'افزایش حجم روی معاملهٔ بازنده',
    PRE_SPEND: 'پیش‌خرج سود نیامده', // his, RES-1 brief (FARSI_COPY_REVIEW §108)
  },
  propose: (tag: string, rule: string): ReactNode => sentence('برچسب خطا «', tag, '» (', ltr(rule), ')'),
  proposeError: 'برچسب خطا ذخیره نشد.',
  // SMB7-A (§113, APPROVED 2026-11-04): «ثبت این اشتباه» is his (the brief), «گشاد شد» his too (STOP-HIST-1, §67).
  suggest: {
    label: 'اشتباه پیشنهادی',
    ask: (tag: string): string => `${tag}؟`,
    accept: 'ثبت این اشتباه',
    dismiss: 'نه',
    chase: (multiple: string, k: string): string => `ورود ${multiple}×ATR فراتر از سطح پلن (مرز ${k}×ATR)`,
    earlyExit: {
      TARGET: (r: string): ReactNode => sentence('خروج دستی؛ بعد از خروج، پلن به هدفش رسید (', ltr(`${r}R`), ')'),
      FOLLOW_MARK: (r: string): ReactNode => sentence('خروج دستی؛ بعد از خروج، پلن به ', ltr(`${r}R`), ' رسید'),
    },
    stopWidened: (count: string): string => `حد ضرر ${count} بار گشاد شد`,
  },
  line: {
    setup: (name: string): ReactNode => sentence('پلی ', ltr(name)),
    setupInherited: (name: string, from: string): ReactNode => sentence('پلی ', ltr(name), ' (', from, ')'),
    noSetup: 'پلی —',
    // «طبق پلن؟» (UX-9, his Q2): the slot is his «طبق پلنم عمل کردم؟», never the plan's link — «پلن —» was read as «no plan».
    adherence: (answer: string): ReactNode => sentence('طبق پلن: ', answer),
    noAdherence: 'طبق پلن؟ —',
    mistakes: (count: string): ReactNode => sentence('اشتباه‌ها ', ltr(count)),
  },
}

export default words
