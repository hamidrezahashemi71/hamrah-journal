import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §59 — **APPROVED by the owner, 2026-10-14** (WRAP-1). His own words, from the brief of 2026-10-13:
 * «مرور روز», «بهترین کار امروز», «بزرگ‌ترین اشتباه», «یک کار برای فردا», «تغییر بعد از مرور»; an unlogged figure reads
 * «ثبت نشده», one word with «هشدارها · ثبت نشده» (his ruling on §59 question 6 — it was «اندازه‌گیری نشده»).
 * Reused as approved: «پر شد» / «پر نشد» / «گرفته نشد» (§53, §56), «چک‌لیست», «ستاپ», «پلن» (§48), «همگام» (§29), and the
 * live guard's own «حفظ سود», «سقف ریسک روزانه», «ریسک مصرف‌شده», «سنجیده نشده».
 * `#review`, rule ids, `R`, setup names and figures stay Latin.
 */
const words: Words<typeof en> = {
  offer: 'مرور روز',
  refused: {
    'day-not-ended': 'مرور روز بعد از تمام شدن روز بروکر باز می‌شود.',
    'clock-unknown': 'هنوز مروری نیست: ساعت بروکر هنوز برای این حساب سنجیده نشده است. اول یک روز را با متاتریدر همگام کنید.',
    'not-reconciled': (difference: ReactNode): ReactNode => sentence('هنوز مروری نیست: ژورنال و متاتریدر ', difference, ' اختلاف دارند. اول تطبیق دهید.'),
    'cannot-reconcile': 'هنوز مروری نیست: الان نمی‌شود متاتریدر را خواند، پس تطبیق ممکن نیست.',
  },
  form: {
    legend: 'مرور روز',
    best: 'بهترین کار امروز',
    mistake: 'بزرگ‌ترین اشتباه',
    tomorrow: 'یک کار برای فردا',
    discipline: 'انضباط، از 1 تا 5',
    noRating: 'بدون نمره',
    left: (count: number): ReactNode => sentence(ltr(String(count)), ' مانده'),
    save: 'ذخیرهٔ مرور',
    saveAnswers: 'ذخیرهٔ پاسخ‌ها',
    edit: 'ویرایش پاسخ‌ها',
    previous: (day: string, text: ReactNode): ReactNode => sentence('در مرور ', ltr(day), ' برای روز بعد گذاشته بودید: ', text),
    // §97 (AI-1C) — APPROVED 2026-10-30. «پیش‌نویس Claude» is his word; «اشتباه» his ruling (Q1).
    fromDraft: 'پیش‌نویس Claude',
  },
  draft: {
    title: (time: string): ReactNode => sentence('پیش‌نویس Claude، ساعت ', ltr(time), ' — پیش از ذخیره ویرایش کنید'),
    exit: (reason: string): string => `دلیل خروج: ${reason}`,
    tags: (tags: string): string => `اشتباه: ${tags}`,
    apply: 'اعمال',
    applied: 'روی کارت',
    applyFailed: 'روی کارت اعمال نشد.',
    plans: 'پلن‌های اجرانشده',
    planLine: (time: string, label: string): ReactNode => sentence(ltr(`${time} ${label}`)),
  },
  saved: {
    rating: (rating: number): ReactNode => sentence('انضباط ', ltr(`${String(rating)}/5`)),
    changed: 'تغییر بعد از مرور',
    again: 'ثبت دوبارهٔ مرور',
    againFailed: 'مرور دوباره ثبت نشد.',
    snapshots: (count: number): ReactNode => sentence(ltr(String(count)), ' نسخه نگه داشته شده'),
    facts: 'واقعیت‌های روز',
  },
  carryOver: {
    line: (day: string, text: ReactNode): ReactNode => sentence('یک کار برای امروز، از مرور ', ltr(day), ': ', text),
    dismiss: 'دیدم',
    notClosed: 'بسته نشد. دوباره امتحان کنید.',
  },
  facts: {
    notMeasured: 'ثبت نشده',
    of: (count: number, total: number): ReactNode => ltr(`${String(count)}/${String(total)}`),
    trades: 'معامله‌ها',
    tradesLine: (count: number, closed: number): ReactNode => sentence(ltr(String(count)), ' · بسته‌شده ', ltr(String(closed))),
    net: 'خالص',
    sumR: (r: string, count: number): ReactNode => sentence('جمع ', ltr(`${r} R`), ' (n=', ltr(String(count)), ')'),
    noR: 'بدون R: هیچ معامله‌ای حد ضرر اولیه ندارد',
    process: 'فرایند',
    setupNamed: 'پلی نام برده شده', // §124 Q1, APPROVED 2026-11-20
    checklist: 'چک‌لیست',
    complete: 'کامل',
    incomplete: 'ناقص',
    unanswered: 'پاسخ داده نشده',
    followedPlan: 'طبق پلن',
    mistakes: 'اشتباه‌ها',
    noMistakes: 'برچسب خطایی نخورده',
    withoutReason: 'بدون دلیل',
    risk: 'ریسک',
    profitLock: 'حفظ سود',
    lockReached: (trigger: ReactNode, peak: ReactNode, last: ReactNode): ReactNode => sentence('در ', trigger, ' فعال شد · اوج ', peak, ' · آخر ', last),
    alerts: 'هشدارها',
    noAlerts: 'ثبت نشده',
    budget: 'سقف ریسک روزانه',
    budgetUsed: 'بیشترین ریسک مصرف‌شده',
    openRisk: 'بیشترین ریسک باز',
    prop: 'قوانین پراپ',
    propOpenRisk: (limit: string, peak: ReactNode): ReactNode => sentence('ریسک باز ', ltr(`${limit} %`), ' · بیشترین ', peak),
    propFloating: (limit: string, peak: ReactNode): ReactNode => sentence('ضرر شناور ', ltr(`${limit} %`), ' · بیشترین ', peak),
    propBasis: { balance_sod: 'از بالانس شروع روز', equity_now: 'از اکوئیتی' },
    // §80 — PROPOSED (PROP-2): the firm's own ceilings of the day.
    ceiling: 'سقف‌های پراپ',
    ceilingDaily: (limit: string, peak: ReactNode): ReactNode => sentence('افت روزانه ', ltr(`${limit} %`), ' · بیشترین ', peak),
    ceilingTotal: (limit: string, peak: ReactNode): ReactNode => sentence('افت کل ', ltr(`${limit} %`), ' · بیشترین ', peak),
    ceilingBreach: { R30: 'افت روزانهٔ پراپ — نقض', R31: 'افت کل پراپ — نقض' },
    plans: 'پلن‌ها',
    plansLine: (written: number, filled: number, notTaken: number, closed: number, open: number): ReactNode =>
      sentence('نوشته ', ltr(String(written)), ' · پر شد ', ltr(String(filled)), ' · گرفته نشد ', ltr(String(notTaken)), ' · پر نشد ', ltr(String(closed)), ' · باز ', ltr(String(open))),
    accuracy: 'دقت تحلیل',
    source: { own: 'تحلیل خودم', ai: 'AI', none: 'بدون تحلیل' },
    accuracyLine: (plans: number, filled: number, target: number, stop: number, undecided: number): ReactNode =>
      sentence('پلن ', ltr(String(plans)), ' · پر شد ', ltr(String(filled)), ' · تارگت ', ltr(String(target)), ' · استاپ ', ltr(String(stop)), ' · نامشخص ', ltr(String(undecided))),
    context: 'ساختار روز',
    contextUnset: 'تعیین نشده',
    // §64 — «روز خبر» is his own word (WRAP-2); the two answers beside it are PROPOSED.
    news: 'روز خبر',
    // §73 — PROPOSED (FIELD-1F): his words, and the sequence read right to left.
    mood: 'حال و هوا',
    moodUnset: 'ثبت نشده',
    moodArrow: ' ← ',
    // §78 — APPROVED by the owner, 2026-10-21 (GREEN-1's plan).
    entry: 'پلن تا ورود (میانه)',
    entryMedian: (minutes: number, n: number): ReactNode => sentence(ltr(String(minutes)), ' دقیقه ', ltr(`(n=${String(n)})`)),
    entryNoPlan: 'بدون پلن',
    entryFast: 'کمتر از 10 دقیقه یا بدون پلن ',
    entryAfterLoss: 'تا 15 دقیقه بعد از ضرر ',
    entryMood: 'حال اولین ورود: ',
    // APPROVED with the EXEC-1 plan, 2026-10-23 (FARSI_COPY_REVIEW §82).
    entries: 'ورودها',
    entriesLine: (plan: number, total: number, manual: number): ReactNode => sentence('ورود از پلن: ', ltr(`${String(plan)}`), ' از ', ltr(String(total)), ' · دستی: ', ltr(String(manual))),
    sweep: 'پلن‌های دیروز',
    sweepLine: (withdrawn: number, missed: number): ReactNode => sentence(ltr(String(withdrawn)), ' کنار گذاشته · ', ltr(String(missed)), ' از دست رفته'),
    newsNone: 'نه',
    newsUnknown: 'نامعلوم — تقویم این روز را پوشش نمی‌داد',
    time: 'ورودها',
    timeLine: (inside: number, outside: number): ReactNode => sentence('داخل ساعت مجاز ', ltr(String(inside)), ' · بیرون ', ltr(String(outside))),
    noHours: 'ساعت مجازی تنظیم نشده',
  },
  failed: 'مرور ذخیره نشد. پاسخ‌هایتان همین‌جاست.',
  export: {
    button: 'خروجی برای AI',
    range: 'چند روز…',
    from: 'از',
    to: 'تا',
    run: 'خروجی این بازه',
    done: (written: number, skipped: number, folder: ReactNode): ReactNode =>
      sentence('خروجی گرفته شد: ', ltr(String(written)), ' روز نوشته شد', folder === null ? '' : sentence(' (', folder, ')'), '، ', ltr(String(skipped)), ' روز کارتی نداشت.'),
    failed: (error: string): ReactNode => sentence('خروجی نوشته نشد. ', error),
    /** WRAP-1 item 2 — `open` is his own wording; `openFailed` is §60, APPROVED 2026-10-14. */
    open: 'باز کردن پوشه',
    openFailed: (error: string): ReactNode => sentence('پوشه باز نشد: ', error),
  },
}

export default words
