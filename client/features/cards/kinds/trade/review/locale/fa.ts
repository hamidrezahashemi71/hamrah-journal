import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../../../app/locale/isolate.ts'
import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §48 — its seven questions **RULED by the owner, 2026-10-11**: «بدون ستاپ (به تشخیص خودم)»,
 * checklist lines that read for a long and a short alike, R17 as one list (the live guard's locale), «تا حدی»,
 * «بیش‌معامله‌گری» for overtrading, and the two blanks as proposed. The rows he was not asked about are still PROPOSED. Reused: «ستاپ» (§43), «پلن», «حد ضرر», «ساعت‌های مجاز» (§41), «افزایش حجم» and «لِگ» (§43); «بله» / «نه» are
 * his checklist's own. Setup names, `M15`, `EGAP`, `FVG`, `Follow-through`, rule ids and figures stay Latin.
 */
const words: Words<typeof en> = {
  setup: {
    label: 'ستاپ',
    blank: 'انتخاب نشده',
    none: 'بدون ستاپ (به تشخیص خودم)',
    inherited: 'از لِگ 1',
  },
  checklist: { title: 'چک‌لیست ورود' },
  answer: { YES: 'بله', NO: 'نه', PARTLY: 'تا حدی', blank: 'پاسخ داده نشده' },
  items: {
    'SP2L@1.0': {
      '1': 'روند M15 هم‌جهت است',
      '2': 'EGAP نیست',
      '3': 'داخل پنجرهٔ زمانی (09:30 تا 12:00 نیویورک)',
      '4': 'بیس وجود دارد',
      '5': 'اسپایک حداکثر 3 کندل',
      '6': 'کندل بریک‌اوت بیرون از بیس بسته شد',
      '7': 'بدنهٔ کندل Follow-through کاملاً بیرون از بیس است',
      '8': 'FVG وجود دارد',
    },
  },
  adherence: { label: 'طبق پلنم عمل کردم؟' },
  mistakes: { label: 'اشتباه‌ها' },
  mistake: {
    ENTERED_EARLY: 'ورود زودهنگام',
    CHASED: 'دنبال قیمت دویدن / ورود دیرهنگام',
    NO_STOP: 'بدون حد ضرر، یا حد ضرر دیرهنگام',
    MOVED_STOP: 'دور کردن حد ضرر',
    EXITED_EARLY: 'خروج زودهنگام (ترس)',
    IGNORED_EXIT_PLAN: 'نادیده گرفتن برنامهٔ خروج',
    OVERSIZED: 'حجم بیش از حد',
    REVENGE: 'معاملهٔ انتقامی / بیش‌معامله‌گری',
    OUTSIDE_HOURS: 'بیرون از ساعت‌های مجاز',
    IGNORED_NEWS: 'نادیده گرفتن خبر',
    ADDED_TO_LOSER: 'افزایش حجم روی معاملهٔ بازنده',
  },
  propose: (tag: string, rule: string): ReactNode => sentence('برچسب «', tag, '» (', ltr(rule), ')'),
  proposeError: 'برچسب ذخیره نشد.',
  line: {
    setup: (name: string): ReactNode => sentence('ستاپ ', ltr(name)),
    setupInherited: (name: string, from: string): ReactNode => sentence('ستاپ ', ltr(name), ' (', from, ')'),
    noSetup: 'ستاپ —',
    adherence: (answer: string): ReactNode => sentence('پلن: ', answer),
    noAdherence: 'پلن —',
    mistakes: (count: string): ReactNode => sentence('اشتباه‌ها ', ltr(count)),
  },
}

export default words
