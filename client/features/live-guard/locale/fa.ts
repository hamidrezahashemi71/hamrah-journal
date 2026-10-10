import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §40 — **APPROVED by the owner, 2026-10-10** (applied in 5L-A-2). Vocabulary from approved sections:
 * `حد ضرر`, `سقف ضرر روزانه` (§14), `ریسک هر معامله`, `متاتریدر`, `رابط` (§22), `ساعت بروکر`, `معامله`, `حساب`, `ژورنال`.
 * His words: «نگهبان ریسک» for *live guard*, «اکوئیتی» for *equity*, «اوج موجودی حساب» for the closed-balance peak and
 * «دراودان» for *drawdown*. Figures stay Latin and isolated.
 */
const words: Words<typeof en> = {
  title: 'نگهبان ریسک',
  rule: {
    R1: (percent: string, loss: string, limit: string): ReactNode =>
      sentence('ضرر امروز به ', ltr(`${percent}%`), ' سقف ضرر روزانهٔ شما رسید: ', ltr(loss), ' از ', ltr(limit), '.'),
    R2: (symbol: string, lots: string): ReactNode =>
      sentence(ltr(symbol), ' با حجم ', ltr(lots), ' لات بعد از پر شدن سقف ضرر روزانه باز شد.'),
    R3: (symbol: string, duration: string): ReactNode => sentence(ltr(symbol), ' ', ltr(duration), ' است که حد ضرر ندارد.'),
    R4: (symbol: string, side: string, risk: string, limit: string): ReactNode =>
      sentence('ریسک باز روی ', ltr(symbol), ' (', side, ') ', ltr(risk), ' است — بیشتر از ', ltr(limit), ' ریسک هر معاملهٔ شما.'),
    R5: (symbol: string, duration: string, loss: string, minutes: string): ReactNode =>
      sentence(ltr(symbol), ' ', ltr(duration), ' بعد از ضرر ', ltr(loss), ' باز شد — داخل بازهٔ ', ltr(minutes), ' دقیقه‌ای شما.'),
    R6: (trades: string, max: string): ReactNode => sentence('معاملهٔ ', ltr(trades), ' امروز — سقف شما ', ltr(max), ' معامله است.'),
    R7: (symbol: string, at: string, from: string, to: string): ReactNode =>
      sentence(ltr(symbol), ' ساعت ', ltr(at), ' باز شد، بیرون از ساعت‌های مجاز شما (', ltr(`${from}–${to}`), ').'),
    R8: (drawdown: string, peak: string): ReactNode =>
      sentence('اکوئیتی ', ltr(drawdown), ' پایین‌تر از اوج موجودی حساب (', ltr(peak), ') است. ریسک هر معامله نصف می‌شود.'),
    other: (rule: string): ReactNode => sentence('قانون ', ltr(rule), ' فعال شد.'),
  },
  legs: (count: string): ReactNode => sentence(ltr(count), ' معاملهٔ باز با هم.'),
  halved: 'تا وقتی حساب در دراودان است، این سقف نصف می‌شود.',
  /** §41 — PROPOSED (5L-A-2). «ثبت‌کننده» is the EA, as in §37. */
  push: {
    expired: 'به تلفن شما فرستاده نشد: ثبت‌کننده به‌موقع آن را برنداشت.',
    silent: 'به تلفن شما فرستاده نشد: ثبت‌کننده پاسخ نمی‌داد.',
    refused: (code: string): ReactNode => sentence('به تلفن شما فرستاده نشد: متاتریدر آن را نپذیرفت (', ltr(code), ').'),
  },
  side: { LONG: 'خرید', SHORT: 'فروش' },
  units: { h: 'ساعت', min: 'دقیقه', s: 'ثانیه' },
  guard: {
    starting: 'نگهبان ریسک در حال شروع است…',
    watching: (at: string): ReactNode => sentence('نگهبان ریسک متاتریدر را زیر نظر دارد — آخرین بررسی ', ltr(at), '.'),
    otherAccount: 'نگهبان ریسک حساب دیگری را زیر نظر دارد: متاتریدر به آن وارد شده است.',
    connector: 'نگهبان ریسک کار نمی‌کند: رابط متاتریدر پاسخ نمی‌دهد.',
    terminal: 'نگهبان ریسک منتظر است: متاتریدر اجرا نیست.',
    route: 'نگهبان ریسک کار نمی‌کند: رابط متاتریدر از ژورنال قدیمی‌تر است. رابط را دوباره اجرا کنید.',
    unreadable: 'نگهبان ریسک پاسخ متاتریدر را نتوانست بخواند، پس چیزی بررسی نمی‌شود.',
    unbound: (login: string): ReactNode =>
      sentence('نگهبان ریسک بیکار است: متاتریدر روی حساب ', ltr(login), ' است که به هیچ حسابی در ژورنال وصل نیست.'),
    clock: 'نگهبان ریسک منتظر است: ساعت بروکر هنوز برای این حساب سنجیده نشده است.',
    unavailable: (rules: string): ReactNode =>
      sentence('الان بررسی نمی‌شود، چون معامله‌های متاتریدر خوانده نشد: ', ltr(rules), '.'),
    unpriced: (symbols: string): ReactNode => sentence('ریسک ', ltr(symbols), ' حساب نمی‌شود: ژورنال ابزاری برای آن ندارد.'),
    noRecorder: 'این حساب هشدار تلفنی ندارد: ثبت‌کننده در متاتریدرِ آن اجرا نمی‌شود. هشدارها اینجا و به‌صورت اعلان ویندوز نشان داده می‌شوند.',
    recorderSilent: 'هشدار تلفنی فرستاده نمی‌شود: ثبت‌کننده در متاتریدر پاسخ نمی‌دهد.',
  },
  /** §41 — PROPOSED (5L-A-2). The words of §40 as he ruled them: «نگهبان ریسک», «دراودان», «بازه», «اوج موجودی حساب». */
  settings: {
    title: 'نگهبان ریسک',
    intro: 'چیزهایی که نگهبان ریسک در این حساب درباره‌شان هشدار می‌دهد. خانهٔ خالی یعنی آن قانون خاموش است. سقف ضرر روزانه و ریسک هر معامله همان‌هایی‌اند که بالا برای خود حساب گذاشته‌اید.',
    noStop: 'بدون حد ضرر بعد از (ثانیه)',
    noStopHint: 'معاملهٔ بازی که این مدت حد ضرر نداشته باشد.',
    noStopError: 'ثانیه را عدد صحیح بین 1 و 3600 وارد کنید، مثلاً 60 — یا برای خاموش کردن قانون خالی بگذارید.',
    revenge: 'بازهٔ بعد از ضرر (دقیقه)',
    revengeHint: 'معاملهٔ تازه‌ای که به این زودی بعد از بستن با ضرر باز شود.',
    revengeError: 'دقیقه را عدد صحیح بین 1 و 1440 وارد کنید، مثلاً 15 — یا برای خاموش کردن قانون خالی بگذارید.',
    drawdown: 'سقف دراودان (%)',
    drawdownHint: 'پایین‌تر از اوج موجودی حساب. تا وقتی برقرار است، ریسک هر معامله نصف می‌شود.',
    drawdownError: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 3.00 — یا برای خاموش کردن قانون خالی بگذارید.',
    maxTrades: 'حداکثر معامله در روز',
    maxTradesHint: 'تا وقتی آن را نگذاشته‌اید خاموش است.',
    maxTradesError: 'عدد صحیحی بین 1 و 1000 وارد کنید، مثلاً 3 — یا برای خاموش کردن قانون خالی بگذارید.',
    hoursFrom: 'ساعت‌های مجاز — از',
    hoursTo: 'ساعت‌های مجاز — تا',
    hoursHint: 'به ساعت خودتان، مثلاً 09:00. تا وقتی هر دو را نگذاشته‌اید خاموش است.',
    hoursError: 'ساعت را مثل 09:00 وارد کنید.',
    hoursPairError: 'برای ساعت‌های مجاز هم شروع و هم پایانِ متفاوت بگذارید، یا هر دو را خالی بگذارید.',
    save: 'ذخیرهٔ آستانه‌ها',
    saving: 'در حال ذخیره…',
    saved: 'ذخیره شد.',
    saveError: 'آستانه‌ها ذخیره نشد.',
    loadError: 'آستانه‌ها خوانده نشد.',
  },
}

export default words
