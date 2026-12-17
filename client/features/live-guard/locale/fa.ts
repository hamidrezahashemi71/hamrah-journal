import type { ReactNode } from 'react'

import { shortMoodName } from '../../../../shared/day-mood/gate.ts'
import type { Mood } from '../../../../shared/schemas/day-mood.ts'
import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'
import ceiling from './ceiling-fa.ts'
import now from './now-fa.ts'
import prop from './prop-fa.ts'

/**
 * `FARSI_COPY_REVIEW.md` §40 — **APPROVED by the owner, 2026-10-10** (applied in 5L-A-2). Vocabulary from approved sections:
 * `حد ضرر`, `سقف ضرر روزانه` (§14), `ریسک هر معامله`, `متاتریدر`, `رابط` (§22), `ساعت بروکر`, `معامله`, `حساب`, `ژورنال`.
 * His words: «نگهبان ریسک» for *live guard*, «اکوئیتی» for *equity*, «اوج موجودی حساب» for the closed-balance peak and
 * «دراودان» for *drawdown*. Figures stay Latin and isolated.
 *
 * §41 — **APPROVED by the owner, 2026-10-10** (5L-B1's dialog): «آستانه‌ها» and «بازهٔ بعد از ضرر» kept; a phone alert is
 * «نوتیفیکیشن», the Windows one «نوتیفیکیشن ویندوز»; a rule that is off is «غیرفعال», not «خاموش».
 * §42 — **APPROVED by the owner, 2026-10-11** (5L-B2's dialog), around the five words he ruled before it: «سقف ریسک
 * روزانه» (the daily risk budget), «ریسک مصرف‌شده» (risk used), «باقی‌مانده» (left), «حفظ سود» (the profit lock),
 * «پایان روز بروکر» (rollover). His two changes: the phone's is «نوتیفیکیشن تلفن» (§41's follow-up), and an account
 * with no recorder reads «بدون ثبت‌کننده», its reason clause dropped.
 * §43 — **APPROVED by the owner, 2026-10-11** (5L-B's dialog), around the four words he ruled before it: «پیرامید»
 * (a pyramid), «پله» (a leg — «لِگ» until §69, 2026-10-18), «افزایش حجم» (an add), and «سربه‌سر» for break-even, from §14. His one change here: R11 reads
 * «که طبق فرمول مجاز است».
 * §44 — PROPOSED (5L-B), around the two he ruled: «دلیل» (the reason he writes) and «ثبت خودکار معامله‌ها» (the switch).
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
    // §79 (GREEN-2, D-662): R6 at his Nth trade, and past it. A row stored before the ruling was always past it.
    R6: (trades: string, max: string): ReactNode => sentence('معامله ', ltr(trades), ' از ', ltr(max), ' — امروز تمام است.'),
    R6over: (trades: string, max: string): ReactNode => sentence('معامله ', ltr(trades), ' از ', ltr(max), ' — بیش از حد روز.'),
    // §79 (GREEN-2, D-665): a mood that ends the day.
    R29: (mood: Mood | null): ReactNode => sentence('حال ', mood === null ? '?' : shortMoodName(mood, 'fa'), ' ثبت شد — طبق قانون Q1 امروز تمام است.'),
    R7: (symbol: string, at: string, from: string, to: string): ReactNode =>
      sentence(ltr(symbol), ' ساعت ', ltr(at), ' باز شد، بیرون از ساعت‌های مجاز شما (', ltr(`${from}–${to}`), ').'),
    R8: (drawdown: string, peak: string): ReactNode =>
      sentence('اکوئیتی ', ltr(drawdown), ' پایین‌تر از اوج موجودی حساب (', ltr(peak), ') است. ریسک هر معامله نصف می‌شود.'),
    R9: (used: string, budget: string): ReactNode =>
      sentence('ریسک مصرف‌شدهٔ امروز ', ltr(used), ' است — بیشتر از سقف ریسک روزانهٔ شما (', ltr(budget), ').'),
    R10: (symbol: string, leg: string): ReactNode =>
      sentence(ltr(symbol), ': پلهٔ ', ltr(leg), ' باز شد در حالی که پلهٔ قبلی هنوز سربه‌سر نشده است.'),
    R11: (symbol: string, leg: string, risk: string, allowed: string): ReactNode =>
      sentence(ltr(symbol), ': ریسک پلهٔ ', ltr(leg), ' ', ltr(risk), ' است — بیشتر از ', ltr(allowed), ' که طبق فرمول مجاز است.'),
    R12: (symbol: string, adds: string, max: string): ReactNode =>
      sentence(ltr(symbol), ': افزایش حجم ', ltr(adds), ' — حداکثر شما ', ltr(max), ' است.'),
    R13: (pnl: string, level: string): ReactNode =>
      sentence('حفظ سود: امروز ', ltr(pnl), ' سود دارید. معاملهٔ تازه باز نکنید — حد ضررها را طوری جابه‌جا کنید که امروز دست‌کم ', ltr(level), ' بماند.'),
    R13a: (level: string): ReactNode => sentence('حفظ سود: حد ضررهای شما هنوز ', ltr(level), ' را نگه نمی‌دارند.'),
    R13b: (symbol: string, lots: string): ReactNode => sentence(ltr(symbol), ' با حجم ', ltr(lots), ' لات بعد از فعال شدن حفظ سود باز شد.'),
    R14: (positions: string, left: string): ReactNode => sentence(ltr(positions), ' معاملهٔ باز — ', ltr(left), ' تا پایان روز بروکر مانده است.'),
    R15: (budget: string): ReactNode => sentence('امروز: سقف ریسک روزانه ', ltr(budget), '.'),
    R16: (symbol: string, from: string, to: string): ReactNode =>
      sentence(ltr(symbol), ': حد ضرر از قیمت دورتر شد، از ', ltr(from), ' به ', ltr(to), '.'),
    // §44 — APPROVED by the owner, 2026-10-11 («خالص روز», «برای دیدن دلیل»); `R19failed` is §45's, approved the same day.
    // §48 — his ruling, 2026-10-11: one list form always, in place of §44's sentence. The parts' words are PROPOSED.
    R17: (symbol: string, at: string, missing: readonly string[]): ReactNode =>
      sentence('معاملهٔ ', ltr(symbol), ' ساعت ', ltr(at), ' — هنوز مانده: ', missing.join('، '), '.'),
    R18: (net: string, alerts: string, without: string): ReactNode =>
      sentence('پایان روز: خالص روز ', ltr(net), ' · هشدارها ', ltr(alerts), ' · معامله‌های بدون دلیل ', ltr(without), '.'),
    R19: (symbol: string, position: string): ReactNode =>
      sentence(ltr(symbol), ' ', ltr(position), ' خودکار ثبت نشد — برای دیدن دلیل، «همگام‌سازی این روز» را باز کنید.'),
    R19failed: 'ثبت خودکار انجام نشد — «همگام‌سازی این روز» را باز کنید.',
    // §56, APPROVED by the owner 2026-10-13: «جایگزین» and «هج» are his answers.
    R20: (symbols: string): ReactNode => sentence('دو سناریوی جایگزین هم‌زمان باز هستند (', ltr(symbols), '): احتمال هج یا ریسک دوبرابر.'),
    /** 5L-C — §60, APPROVED by the owner 2026-10-14 («تصویر», «ورود / خروج»). */
    R21noChart: (frame: string, symbol: string, side: string): ReactNode =>
      sentence('تصویر ', ltr(frame), ' از ', ltr(symbol), ' در ', side, ' گرفته نشد: چارت ', ltr(frame), ' این نماد در متاتریدر باز نبود.'),
    R21failed: (frame: string, symbol: string, side: string, error: string): ReactNode =>
      sentence('تصویر ', ltr(frame), ' از ', ltr(symbol), ' در ', side, ' گرفته نشد: خطای متاتریدر ', ltr(error), '.'),
    /** 5L-D — §61, APPROVED 2026-10-14. «ساعت بروکر» is §40's; «هشدار قیمت» is his own word (2026-10-14). */
    R22: (currency: string, event: string, minutes: string, local: string, broker: string): ReactNode =>
      sentence(ltr(`${currency} ${event}`), ' تا ', ltr(minutes), ' دقیقهٔ دیگر — ساعت ', ltr(local), ' به وقت شما (', ltr(broker), ' ساعت بروکر).'),
    R23: (currency: string, event: string, local: string, until: string): ReactNode =>
      sentence('بازهٔ خبر: ', ltr(`${currency} ${event}`), ' ساعت ', ltr(local), ' — تا ', ltr(until), '.'),
    R24: (symbol: string, side: string, quote: string, level: string, note: string | null): ReactNode =>
      sentence(ltr(symbol), ': ', ltr(side), ' به ', ltr(quote), ' رسید — هشدار قیمت شما روی ', ltr(level), '.', note === null ? '' : ` «${note}»`),
    R25: (symbol: string, side: string, context: string, lots: string, allowed: string): ReactNode =>
      sentence(ltr(symbol), ' ', side, ' ', ltr(lots), ' لات خلاف ساختار روز (', context, ') — ساختار تا ', ltr(allowed), ' لات اجازه می‌دهد.'),
    R26: (symbol: string, side: string): ReactNode => sentence(ltr(symbol), ' ', side, ' بدون تعیین ساختار روز باز شد.'),
    // §177 row 22 (RISK-FRAME-1, D-1207), APPROVED 2026-12-17: a symbol's realized loss at the day cap he typed for it.
    R33: (symbol: string, loss: string, cap: string, pct: string): ReactNode =>
      sentence(ltr(symbol), ': ضرر امروز ', ltr(loss), ' به سقفش ', ltr(cap), ' (', ltr(pct), ') رسید — امروز ارسال دیگری روی ', ltr(symbol), ' نیست'),
    other: (rule: string): ReactNode => sentence('قانون ', ltr(rule), ' فعال شد.'),
  },
  dayContext: { UP: 'صعودی', DOWN: 'نزولی', RANGE: 'رنج' },
  shotSide: { entry: 'ورود', exit: 'خروج' },
  // §48 — what R17 names as still missing on a closed trade. «طبق پلن؟» is his ruling (2026-10-11), over «پاسخ پلن».
  missing: { reason: 'دلیل', setup: 'پلی', adherence: 'طبق پلن؟', exit: 'دلیل خروج' }, // `exit`: GREEN-3, PROPOSED
  legs: (count: string): ReactNode => sentence(ltr(count), ' معاملهٔ باز با هم.'),
  halved: 'تا وقتی حساب در دراودان است، این سقف نصف می‌شود.',
  perTrade: (risk: string): ReactNode => sentence('ریسک هر معامله ', ltr(risk), '.'),
  lockAt: (trigger: string, level: string): ReactNode => sentence('حفظ سود از ', ltr(`+${trigger}`), '، با نگه داشتن ', ltr(level), '.'),
  /** §41 — APPROVED. «ثبت‌کننده» is the EA, as in §37. */
  push: {
    expired: 'به تلفن شما فرستاده نشد: ثبت‌کننده به‌موقع آن را برنداشت.',
    silent: 'به تلفن شما فرستاده نشد: ثبت‌کننده پاسخ نمی‌داد.',
    refused: (code: string): ReactNode => sentence('به تلفن شما فرستاده نشد: متاتریدر آن را نپذیرفت (', ltr(code), ').'),
  },
  // §61 — APPROVED 2026-10-14. Telegram's reason stays in English, as every server sentence (D-159).
  telegramFailed: (error: string): ReactNode => sentence('به تلگرام فرستاده نشد: ', ltr(error), '.'),
  // §64 — PROPOSED (WRAP-2 item 1).
  telegramTest: 'ژورنال همراه — پیام آزمایشی. هشدارهای سطح‌هایی که انتخاب کرده‌اید اینجا می‌رسند.',
  // «نادیده» is his own word (2026-10-14).
  news: { ignore: 'نادیده', ignored: 'نادیده گرفته شد — دوباره هشدار بده' },
  // §150 rows 8–10 — APPROVED 2026-11-24 (DESK-NOTIFY-1B, D-1137): the speaker's name and its tooltip, on and silenced.
  muteToday: {
    label: 'صدای این هشدار',
    on: 'روشن — بزنید تا تا پایان روز بروکر همه‌جا ساکت شود؛ قانونش همچنان اجرا می‌شود.',
    off: 'ساکت تا پایان روز بروکر — برای شنیدن دوباره بزنید.',
    notSent: (count: number): string => `${String(count)} پیام به تلگرام فرستاده نشد`,
  },
  // §75 — APPROVED by the owner, 2026-10-19 (FIELD-3's brief): the two tooltips shortened, his Q1. «سطح» is §61's; the
  // digits Latin, a level with none left out (his answer Q3 in FIELD-2's plan).
  fold: {
    summary: (total: number, levels: readonly { readonly level: number; readonly count: number }[]): string =>
      [`${String(total)} هشدار`, ...levels.map(({ level, count }) => `سطح ${String(level)}: ${String(count)}`)].join(' · '),
    open: 'همهٔ هشدارها',
    close: 'جمع کردن',
    // §76 — APPROVED 2026-10-20 (FIELD-3; «+2 دیگر» stands, D-643).
    more: (count: number): string => `+${String(count)} دیگر`,
    none: 'هشداری نیست',
  },
  prop,
  ceiling,
  now,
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
    // §98 (TERM-1 item 00) — PROPOSED, but «مبنای امروز: موجودی اولیه (حساب امروز ساخته شد)» is his (brief 2026-10-30).
    basisUnknown: (rules: string): ReactNode =>
      sentence('الان بررسی نمی‌شود، چون موجودی شروع روز نامعلوم است: ', ltr(rules), '.'),
    openingBasis: 'مبنای امروز: موجودی اولیه (حساب امروز ساخته شد)',
    // §52 — RULED 2026-10-12 (applied in UX-5). These two replace §40's approved `unpriced`, and `unknown.unpriced` below is reworded with them.
    // `scaleDiffers` ends as §57's C, his ruling of 2026-10-13: the app cannot register a specification again, so it no longer says to.
    notDefined: (symbols: string): ReactNode =>
      sentence('ریسک ', ltr(symbols), ' حساب نمی‌شود: این حساب مشخصات آن را ثبت نکرده است. در صفحهٔ متاتریدر، از «ثبت مشخصات»، مشخصات این نماد را ثبت کنید.'),
    scaleDiffers: (symbols: string): ReactNode =>
      sentence('ریسک ', ltr(symbols), ' حساب نمی‌شود: مقیاس قیمت در مشخصات این حساب با مقیاس ترمینال یکی نیست. بقیهٔ قاعده‌های نگهبان کار می‌کنند.'),
    budget: (budget: string, used: string, left: string): ReactNode =>
      sentence('سقف ریسک روزانه ', ltr(budget), ' · ریسک مصرف‌شده ', ltr(used), ' · باقی‌مانده ', ltr(left), '.'),
    budgetUnknown: (budget: string, reason: string): ReactNode =>
      sentence('سقف ریسک روزانه ', ltr(budget), ' · ریسک مصرف‌شده نامشخص است: ', reason),
    unknown: {
      'no-stop': 'یک معاملهٔ باز حد ضرر ندارد.',
      unpriced: 'این حساب برای یک نمادِ باز مشخصاتِ قابل‌استفاده‌ای ندارد.',
      'exit-cost': 'معاملهٔ ورودِ یک معاملهٔ باز خوانده نشد.',
    },
    budgetHalved: 'امروز نصف شده: روز در دراودان شروع شد.',
    trades: (trades: string, max: string): ReactNode => sentence('معامله ', ltr(trades), ' از ', ltr(max)),
    lockWaiting: (trigger: string): ReactNode => sentence('حفظ سود از ', ltr(`+${trigger}`), '.'),
    lockActive: (secured: string, level: string): ReactNode =>
      sentence('حفظ سود فعال است: معاملهٔ تازه باز نکنید. حد ضررهای شما ', ltr(secured), ' از ', ltr(level), ' را نگه می‌دارند.'),
    lockActiveUnknown: (level: string): ReactNode =>
      sentence('حفظ سود فعال است: معاملهٔ تازه باز نکنید. حد ضررها باید ', ltr(level), ' را نگه دارند.'),
    connectorOnly: (rules: string): ReactNode =>
      sentence('بدون ثبت‌کننده: ', ltr(rules), ' در این حساب در دسترس نیست.'),
    noRecorder: 'این حساب نوتیفیکیشن تلفن ندارد: ثبت‌کننده در متاتریدرِ آن اجرا نمی‌شود. هشدارها اینجا و به‌صورت نوتیفیکیشن ویندوز نشان داده می‌شوند.',
    recorderSilent: 'نوتیفیکیشن تلفن فرستاده نمی‌شود: ثبت‌کننده در متاتریدر پاسخ نمی‌دهد.',
    // §61 — APPROVED 2026-10-14.
    calendarNone: 'هشدار خبر برای این حساب فعال نیست: ثبت‌کننده (1.30) تقویم متاتریدر را برای آن نفرستاده است.',
    calendarStale: 'هشدار خبر از تقویمی قدیمی‌تر از دو ساعت خوانده می‌شود: ثبت‌کننده در متاتریدر اجرا نیست.',
    priceUnjudged: (symbols: string): ReactNode => sentence('هشدار قیمت ', ltr(symbols), ' الان بررسی نمی‌شود: قیمت متاتریدر در دسترس نیست.'),
  },
  /** §41 — APPROVED. The words of §40 as he ruled them: «نگهبان ریسک», «دراودان», «بازه», «اوج موجودی حساب». The last four boxes are §42. */
  settings: {
    title: 'نگهبان ریسک',
    intro: 'چیزهایی که نگهبان ریسک در این حساب درباره‌شان هشدار می‌دهد. خانهٔ خالی یعنی آن قانون غیرفعال است. سقف ضرر روزانه و ریسک هر معامله همان‌هایی‌اند که بالا برای خود حساب گذاشته‌اید.',
    noStop: 'بدون حد ضرر بعد از (ثانیه)',
    noStopHint: 'معاملهٔ بازی که این مدت حد ضرر نداشته باشد.',
    noStopError: 'ثانیه را عدد صحیح بین 1 و 3600 وارد کنید، مثلاً 60 — یا برای غیرفعال کردن قانون خالی بگذارید.',
    revenge: 'بازهٔ بعد از ضرر (دقیقه)',
    revengeHint: 'معاملهٔ تازه‌ای که به این زودی بعد از بستن با ضرر باز شود.',
    revengeError: 'دقیقه را عدد صحیح بین 1 و 1440 وارد کنید، مثلاً 15 — یا برای غیرفعال کردن قانون خالی بگذارید.',
    drawdown: 'سقف دراودان (%)',
    drawdownHint: 'پایین‌تر از اوج موجودی حساب. تا وقتی برقرار است، ریسک هر معامله نصف می‌شود.',
    drawdownError: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 3.00 — یا برای غیرفعال کردن قانون خالی بگذارید.',
    maxTrades: 'حداکثر معامله در روز',
    maxTradesHint: 'تا وقتی آن را نگذاشته‌اید غیرفعال است.',
    maxTradesError: 'عدد صحیحی بین 1 و 1000 وارد کنید، مثلاً 3 — یا برای غیرفعال کردن قانون خالی بگذارید.',
    hoursFrom: 'ساعت‌های مجاز — از',
    hoursTo: 'ساعت‌های مجاز — تا',
    hoursHint: 'به ساعت خودتان، مثلاً 09:00. تا وقتی هر دو را نگذاشته‌اید غیرفعال است.',
    hoursError: 'ساعت را مثل 09:00 وارد کنید.',
    hoursPairError: 'برای ساعت‌های مجاز هم شروع و هم پایانِ متفاوت بگذارید، یا هر دو را خالی بگذارید.',
    budget: 'سقف ریسک روزانه (%)',
    budgetHint: 'از موجودیِ شروع روز بروکر: ضرر بسته‌شدهٔ امروز به‌اضافهٔ ریسک باز تا حد ضررها.',
    budgetError: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 2.00 — یا برای غیرفعال کردن قانون خالی بگذارید.',
    lockTrigger: 'حفظ سود از (%)',
    lockTriggerHint: 'وقتی سود روز به این اندازه برسد: معاملهٔ تازه باز نکنید.',
    lockTriggerError: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 2.00 — یا هر دو خانهٔ حفظ سود را خالی بگذارید.',
    lockLevel: 'حفظ سود نگه می‌دارد (%)',
    lockLevelHint: 'مقداری که حد ضررها باید از آن به بعد نگه دارند. بیشتر از خانهٔ قبلی نباشد.',
    lockLevelError: 'درصدی بین 0.01 و عددِ «حفظ سود از» وارد کنید، مثلاً 1.00 — هر دو خانهٔ حفظ سود را پر کنید، یا هر دو را خالی بگذارید.',
    rollover: 'پایان روز بروکر',
    rolloverHint: 'به ساعت سرور بروکر، مثلاً 23:55 یا 00:00. تا وقتی آن را نسنجیده‌اید غیرفعال است.',
    rolloverError: 'ساعت را مثل 23:55 وارد کنید.',
    maxAdds: 'حداکثر افزایش حجم در هر پیرامید',
    maxAddsHint: '2 یعنی سه پله. خانهٔ خالی یعنی این قانون غیرفعال است.',
    maxAddsError: 'عدد صحیحی بین 0 و 10 وارد کنید، مثلاً 2 — یا برای غیرفعال کردن قانون خالی بگذارید.',
    // PLAN-3 (D-837, §100): the four weights are the grade's four rows — A, B, C against, C near the news.
    ctxWith: 'وزن A — هم‌جهت',
    ctxWithHint: 'خرید در روز صعودی، فروش در روز نزولی. 1.00 یعنی حجم کامل.',
    ctxRange: 'وزن B — رنج',
    ctxRangeHint: 'هر جهتی در روز رنج.',
    ctxAgainst: 'وزن C — خلاف ساختار',
    ctxAgainstHint: 'خرید در روز نزولی، فروش در روز صعودی — و هر C که خودتان انتخاب کنید.',
    newsWeight: 'وزن C — نزدیک خبر',
    newsWeightHint: 'درجهٔ C که قاعده برای خبر می‌دهد: تا 30 دقیقه پیش و پس از انتشار یک خبر پراهمیت روی یکی از ارزهای نماد. خلاف ساختار و نزدیک خبر: کوچک‌ترِ دو وزن.',
    weightError: 'وزنی بین 0.00 و 1.00 وارد کنید، مثلاً 0.75.',
    autoRecord: 'ثبت خودکار معامله‌ها از متاتریدر',
    autoRecordHint: 'با باز شدن هر معامله یک کارت معامله و با هر خروج یک کارت نتیجه. نوشتن دلیل با خود شماست.',
    saveError: 'آستانه‌ها ذخیره نشد.',
    loadError: 'آستانه‌ها خوانده نشد.',
  },
}

export default words
