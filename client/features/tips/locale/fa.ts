import { TIP_ANSWER_WORDS } from '../../../../shared/tips/words.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §112, APPROVED 2026-11-03. «چرا الان»، «✓ ثبت شد»، «همهٔ درس‌ها»، «حداکثر نکته در روز»، «فاصلهٔ تکرار» و «نکته‌های امروز» are the
 * spec's own (§5); «به‌دردبخور بود» and «الان نه» the spec's tip card's, through `TIP_ANSWER_WORDS`. Every other word was
 * proposed, and stands (Q1–Q6). Figures Latin (UX rule 5).
 */
const fa: Words<typeof en> = {
  label: 'نکتهٔ منتور',
  why: (reason) => `چرا الان: ${reason}`,
  useful: TIP_ANSWER_WORDS.fa.useful,
  notNow: TIP_ANSWER_WORDS.fa.notNow,
  answered: 'ثبت شد',
  allLessons: 'همهٔ درس‌ها',
  answerError: 'پاسخ ثبت نشد',
  liked: {
    title: 'نکته‌های به‌دردبخور امروز',
    close: 'جمع کردن نکته‌های به‌دردبخور امروز',
    rail: 'نکته‌های به‌دردبخور امروز',
    empty: 'هنوز هیچ — نکته‌ای که به‌دردبخور بزنید، برای امروز اینجا جمع می‌شود.',
  },
  settings: {
    title: 'نکته‌ها',
    maxPerDay: 'حداکثر نکته در روز',
    maxPerDayHint: '0 یعنی خاموش. «حال پایان روز» و «ضرر دوم امروز» همیشه می‌آیند.',
    repeatGap: 'فاصلهٔ تکرار (روز)',
    windowSeconds: 'ماندن پنجرهٔ نکته (ثانیه)',
    desktop: 'نکتهٔ منتور در پنجره‌ای در گوشهٔ صفحه',
    desktopHint: 'در زمان‌های تصادفی، پس از اولین باز کردن ژورنال در آن روز؛ هرگز وقتی پنجره‌ای از ژورنال باز است.',
    // §150 row 11 — APPROVED 2026-11-24 (DESK-NOTIFY-1B, D-1137).
    desktopOn: 'روشن — پنجرهٔ منتور در زمان‌هایش می‌آید. برای خاموش کردن بزنید.',
    desktopOff: 'خاموش — پنجره‌ای نمی‌آید. برای روشن کردن بزنید.',
    machine: 'این‌ها تنظیمات همین رایانه است — در پشتیبان نیست. نکته‌ها هرگز به تلگرام نمی‌روند.',
    loadError: 'تنظیمات نکته‌ها خوانده نشد.',
    saveError: 'تنظیمات نکته‌ها ذخیره نشد',
    error: (min, max) => `عددی صحیح از ${String(min)} تا ${String(max)}.`,
  },
  review: {
    title: 'نکته‌های امروز',
    none: 'آن روز نکته‌ای نشان داده نشد.',
    answers: { USEFUL: TIP_ANSWER_WORDS.fa.useful, NOT_NOW: TIP_ANSWER_WORDS.fa.notNow, none: 'بی‌پاسخ' },
  },
  lessons: {
    week: (shown, useful, notNow) => `این هفته: ${String(shown)} نکته · ${String(useful)} به‌دردبخور · ${String(notNow)} الان نه`,
    row: (shown, useful) => `${String(shown)} بار · ${String(useful)} به‌دردبخور`,
    waiting: 'نکته‌ها با فعال شدن T2 شروع می‌شوند — «در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن».',
  },
}

export default fa
