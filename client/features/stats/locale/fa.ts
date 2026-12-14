import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §108 — **APPROVED by the owner, 2026-11-02** (STATS-1B item 00): Q1 Latin digits stand
 * («1.3–2.0 بازهٔ شروع»); Q2 «کمترین اکوئیتی روز», the hollow point «≤ بدترین حالت» with its hint; Q3 «ورود با وجود
 * هشدار پنل»; Q4 «نمونه‌های کم» the heading, «نمونه کم» each cell. The brief's own words are his: «اجرای پلن», «چه چیزی
 * کار می‌کند», «چه چیزی هزینه داشت», «منحنی اکوئیتی», «روز بعد از سقف جدید», «ذخیرهٔ CSV»; «نمونه کم» is §107's,
 * «مکانیکی» §106's. Figures Latin (UX rule 5) — the caption too.
 */
const fa: Words<typeof en> = {
  title: 'آمار',
  from: 'از',
  to: 'تا',
  loadError: (why: string): string => `آمار خوانده نشد: ${why}`,
  /** §121 B3 — APPROVED by the owner, 2026-11-20 (Q6: the shorter line). */
  failure: {
    JOURNAL_BUSY: 'ژورنال مشغول بود — دوباره باز کنید',
    JOURNAL_UNREADABLE: 'فایل ژورنال باز نشد — علتش در لاگ سرور ثبت شد',
    DATA_INCOHERENT: 'داده‌های آمار با هم نمی‌خوانند — جایش در لاگ سرور ثبت شد',
    UNKNOWN: 'خطای سرور — جزئیاتش در لاگ سرور ثبت شد',
  },
  accountsError: (why: string): string => `حساب‌ها خوانده نشد: ${why}`,
  /** §166 row 1 — APPROVED by the owner, 2026-12-06 09:50 (D-1162). */
  unknownAccount: 'هیچ‌یک از حساب‌های باز شما این نشانی را ندارد.',
  empty: 'در این بازه معامله‌ای نیست — بازه را بزرگ‌تر کنید، یا اول یک معامله ثبت کنید.',
  mode: { SIM: 'شبیه‌ساز', MECHANICAL: 'مکانیکی' },
  small: 'نمونه کم',
  noR: 'بدون R',
  execution: {
    title: 'اجرای پلن',
    fromPlan: (from: number, n: number): string => `از پلن: ${String(from)} از ${String(n)}`,
    adherence: (yes: number, partly: number, no: number, none: number): string =>
      `طبق پلن بودم؟ بله ${String(yes)} · تا حدی ${String(partly)} · نه ${String(no)} · بی‌پاسخ ${String(none)}`,
    exits: (byPlan: number, closes: number, other: number, unread: number): string =>
      `خروج طبق قانون: ${String(byPlan)} از ${String(closes)} · دیگر ${String(other)} · دلیل نامعلوم ${String(unread)}`,
    gates: (gated: number, n: number, rows: number): string => `ورود با وجود هشدار پنل: ${String(gated)} از ${String(n)} (${String(rows)} ردیف)`,
    mistakes: (perTrade: string, total: number, n: number): string => `اشتباه در هر معامله: ${perTrade} (${String(total)} برچسب، n ${String(n)})`,
    outside: (outside: number, read: number): string => `پلی خارج از فهرست حساب: ${String(outside)} از ${String(read)}`,
  },
  works: 'چه چیزی کار می‌کند',
  costs: 'چه چیزی هزینه داشت',
  mistakes: 'اشتباه‌ها',
  smallTitle: 'نمونه‌های کم',
  none: 'در این بازه نیست.',
  columns: { cell: 'خانه', sum: 'جمع', perTrade: 'هر معامله' },
  dimension: {
    setup: 'پلی', entry_type: 'نوع ورود', entry_mood: 'حال هنگام ورود', session: 'سشن', plan_age: 'سن پلن',
    since_loss: 'فاصله از آخرین زیان', trade_no: 'معاملهٔ چندم روز', exit_reason: 'خروج', after_peak: 'روز بعد از سقف جدید',
    order_type: 'نوع سفارش', // GREEN-4, §122 PROPOSED
  },
  key: {
    notSaid: 'ثبت نشده', NO_PLAN: 'بدون پلن', LT10: 'کمتر از 10 دقیقه', '10_60': '10 تا 60 دقیقه', GT60: 'بیش از 60 دقیقه',
    LT15: 'کمتر از 15 دقیقه', GE15: '15 دقیقه یا بیشتر', NONE: 'بدون زیان قبلی', MIXED: 'چندگانه', YES: 'بله', NO: 'نه',
    tradeNo: (n: string): string => `معاملهٔ ${n}`, tradeLater: 'معاملهٔ 3 به بعد', AFTER_CLOSE: 'پلی پس از بستن', // §171 row 24
  },
  equity: {
    title: 'منحنی اکوئیتی',
    question: 'حساب کجا ایستاده و چقدر به حدهای پراپ نزدیک شد؟',
    legend: {
      balance: 'موجودی', equity: 'کمترین اکوئیتی روز', bound: '≤ بدترین حالت',
      boundHint: 'برآورد از بدترین حرکت معامله‌ها — اکوئیتی واقعی روز از این پایین‌تر نرفته است',
      peak: 'سقف', r31: 'حد کل (R31)', r30: 'حد روزانه (R30)',
    },
    profitFactor: (value: string, n: number): ReactNode => sentence('ضریب سود ', ltr(value), ` (n ${String(n)})`),
    noLoss: (n: number): string => `ضریب سود: بدون زیان (n ${String(n)})`,
    caption: '1.3–2.0 بازهٔ شروع',
    drawdown: 'بیشترین افت',
    ofPeak: (pct: string, n: number): ReactNode => sentence(ltr(pct), ` از سقف · ${String(n)} معامله`),
    streak: 'طولانی‌ترین زنجیرهٔ زیان',
    trades: (n: number): string => `${String(n)} معامله`,
    worstDay: 'بدترین روز',
    noneYet: 'ندارد',
  },
  missed: {
    title: 'پلی‌های از دست رفته',
    line: (n: number, target: number, stop: number, neither: number, ambiguous: number, unread: number): string =>
      `${String(n)} از دست رفته — به هدف ${String(target)} · به حد ضرر ${String(stop)} · هیچ‌کدام ${String(neither)} · نامعلوم ${String(ambiguous)} · خوانده نشده ${String(unread)}`,
    // PLAY-1A (D-994) — FARSI_COPY_REVIEW §124, APPROVED by the owner, 2026-11-20 (Q1: «پلی» everywhere). «فرضی» and «هرگز جمع نمی‌شود» are the brief's.
    plays: {
      caption: 'به تفکیک پلی — فرضی: اگر گرفته بودم. هرگز با معامله‌های واقعی جمع نمی‌شود.',
      columns: { play: 'پلی', target: 'به هدف', stop: 'به حد ضرر', winRate: 'نرخ برد فرضی', meanR: 'میانگین R فرضی' },
      noDecided: 'هنوز هیچ‌کدام به هدف یا حد ضرر نرسیده',
      unknownR: (n: number): string => `R نامعلوم: ${String(n)}`,
    },
  },
  // STATS-1B — §109 PROPOSED. His: the two captions, «پیش‌بینی بریک‌اوت», «ضبط حرکت», «مکانیکی در برابر من», «کمترین»;
  // «ادامه داد» and «فعال نشد» §105's, «فشردگی · تاچ · جا · خبر» §104's, «مکانیکی» §106's. The rest proposed.
  process: {
    title: 'فرایند × نتیجه',
    right: 'فرایند درست',
    broken: 'فرایند شکسته',
    won: 'سود',
    lost: 'زیان',
    captionLost: 'زیان با فرایند درست = داده',
    captionWon: 'سود با فرایند شکسته = خطر',
    trades: (n: number): string => `معامله‌ها (${String(n)})`,
  },
  skills: {
    title: 'سه مهارت، ماهانه',
    name: { IDEA: 'ایده', EXECUTION: 'اجرا', PERFORMANCE: 'عملکرد' },
    lowest: 'کمترین',
  },
  breakouts: {
    title: 'پیش‌بینی بریک‌اوت',
    stamped: (n: number, noTrigger: number, noTriggerWord: string): string => `پلن‌های مهرخورده: ${String(n)} · ${noTriggerWord}: ${String(noTrigger)}`,
    columns: { bucket: 'دسته', triggered: 'فعال‌شده', followed: 'ادامه داد', taken: 'معامله‌های گرفته‌شده' },
    dimension: { compression: 'فشردگی', touches: 'تاچ', approach: 'رویکرد', session: 'سشن', room: 'جا', news: 'خبر' },
    key: {
      TIGHT: (edge: string): string => `کمتر از ${edge}`,
      MID: (low: string, high: string): string => `${low}–${high}`,
      LOOSE: (edge: string): string => `بیش از ${edge}`,
      touches: (n: string): string => `${n} تاچ`,
      SHORT: (edge: string): string => `کمتر از ${edge}`,
      ROOM: (edge: string): string => `${edge} یا بیشتر`,
      NEAR: (minutes: string): string => `کمتر از ${minutes} دقیقه`,
      FAR: (minutes: string): string => `${minutes} دقیقه یا بیشتر`,
      unknown: 'نامعلوم',
    },
  },
  capture: {
    title: 'ضبط حرکت',
    trades: (n: number): string => `معامله با خوانش حرکت: ${String(n)}`,
    median: (pct: string, n: number): ReactNode => sentence('میانهٔ ضبط: ', ltr(pct), ` (n ${String(n)})`),
    available: 'بهترین حرکت‌ها',
    realised: 'محقق‌شده',
    givenBack: 'پس‌داده',
  },
  versus: {
    title: 'مکانیکی در برابر من',
    only: 'فقط روزهایی از شبیه‌ساز را مقایسه می‌کند که بازیکن مکانیکی در آن‌ها پلن گذاشت — در این بازه روزی نیست.',
    days: (n: number): string => `روزهایی که بازیکن پلن گذاشت: ${String(n)}`,
    me: 'من',
    player: 'مکانیکی',
  },
  speed: {
    title: 'سرعت',
    analysisToPlan: 'تحلیل ← پلن',
    planToSend: 'پلن ← ارسال',
    median: (duration: string, n: number): string => `میانه ${duration} (n ${String(n)})`,
  },
  exports: {
    csv: 'ذخیرهٔ CSV',
    csvDone: 'ذخیره شد در',
    csvNone: 'پوشه‌ای انتخاب نشد — چیزی نوشته نشد.',
    csvRefused: (why: string): string => `ذخیره نشد: ${why}`,
    aiDone: (days: number): string => `${String(days)} روز و آمار بازه نوشته شد در`,
    failed: (why: string): string => `انجام نشد: ${why}`,
  },
  // STATS-1C group A (D-986) — §123, APPROVED by the owner, 2026-11-20 (Q2 «میانگین برد / باخت», Q3 «بازهٔ اطمینان»,
  // Q4 the column «پلی»). «R نامعلوم» and «نمونه کم است» are his (the brief); figures Latin.
  expectancy: {
    title: 'امید ریاضی',
    mean: 'امید ریاضی هر معامله',
    interval: (low: string, high: string): ReactNode => sentence('بازهٔ اطمینان ', ltr('95%'), ': ', ltr(low), ' تا ', ltr(high)),
    n: (n: number, withR: number): string => `n ${String(n)} · با R ${String(withR)}`,
    unknownR: (n: number): string => `R نامعلوم: ${String(n)}`,
    small: 'نمونه کم است',
    winLoss: 'میانگین برد · میانگین باخت',
    win: 'میانگین برد',
    loss: 'میانگین باخت',
    ratio: (money: string, r: string): ReactNode => sentence('نسبت ', ltr(money), ' · به R ', ltr(r)),
    noRatio: 'نسبت: یک سود و یک زیان لازم است',
    flat: (n: number): string => `خالص دقیقاً صفر: ${String(n)}`,
    typedLater: 'ریسک بعداً واردشده:', // §126, APPROVED 2026-11-20 — the queue's own words
  },
  unit: { label: 'نمایش به' },
  rolling: {
    title: 'امید ریاضی در طول زمان',
    question: 'امید ریاضی‌ام در 20 و 50 معاملهٔ آخر پایدار مانده است؟',
    w20: '20 معاملهٔ آخر',
    w50: '50 معاملهٔ آخر',
    notYet: (n: number, needed: number): string => `با ${String(needed)} معاملهٔ بسته رسم می‌شود — تا الان ${String(n)}.`,
    latest: 'آخرین',
  },
  // §164 (UX-13A, approved 2026-12-05 11:36).
  pointer: {
    hint: 'با ← و → هر نقطه را بخوانید',
    trade: (k: number): string => `معاملهٔ ${String(k)}`,
    unknown: 'نامعلوم',
  },
  plays: {
    title: 'به تفکیک پلی',
    columns: { play: 'پلی', winRate: 'نرخ برد', expectancy: 'امید ریاضی', net: 'خالص' },
    // SETUP-BULK-1 (D-1188) — §171 rows 23–24, PROPOSED.
    afterClose: { title: 'پلی پس از بستن', hint: 'پلی این معامله‌ها بعد از بسته شدن تعیین شد — شاهدِ انتخابِ پیش از معامله نیستند.' },
  },
  // STATS-1C group B (D-987) — §123, APPROVED 2026-11-20 (Q6 no rule numbers, Q9 the shorter sentence). «طبق پلن» and
  // «R:R هدف» are his (the brief).
  kpi: {
    title: 'نمای کلی',
    winRate: 'نرخ برد',
    winRateValue: (pct: string, wins: number, n: number): ReactNode => sentence(ltr(pct), ` (${String(wins)} از ${String(n)})`),
    trades: 'معامله‌ها',
    tradesValue: (closed: number, open: number): string => `${String(closed)} بسته · ${String(open)} باز`,
    daily: 'افت روزانه',
    total: 'افت کل',
    used: (bound: boolean, used: string, cap: string, pct: string): ReactNode => sentence(ltr(`${bound ? '≤ ' : ''}${used}`), ' از ', ltr(cap), ' (', ltr(pct), ')'),
    worstDay: (day: string): string => `بدترین روز ${day}`,
    unmeasured: (n: number): string => `اندازه‌گیری نشده: ${String(n)} روز`,
    noneMeasured: (n: number): string => `روزی اندازه‌گیری نشد — ${String(n)} روز بی‌خوانش`,
    off: 'خاموش',
    trailing: 'از سقف بالانس — این‌جا سنجیده نمی‌شود',
  },
  outcomes: {
    title: 'نتیجهٔ معامله‌ها',
    question: 'معامله‌های بسته‌ام چطور تمام شدند؟',
    part: { win: 'برد', loss: 'باخت', breakeven: 'سربه‌سر', early_exit: 'خروج پیش از هدف', outside_plan: 'خارج از پلن' },
    winRate: (pct: string, wins: number, n: number): ReactNode => sentence('نرخ برد ', ltr(pct), ` (${String(wins)} از ${String(n)})`),
    count: (n: number, pct: string): ReactNode => sentence(`${String(n)} · `, ltr(pct)),
  },
  daily: {
    title: 'سود و زیان روزانه',
    question: 'معامله‌های هر روز چقدر ساختند، و دوره کجا ایستاده است؟',
    bars: 'معامله‌های روز',
    line: 'جمع تا این روز',
    total: 'جمع دوره',
  },
  trades: {
    title: 'معامله‌ها',
    summary: (n: number): string => `معامله‌های بسته (${String(n)})`,
    // UX-10B item 7 (D-1018) — §131, APPROVED 2026-11-20. «خرید» / «فروش», «حد ضرر» and «هدف» are the app's own words.
    columns: {
      day: 'روز', time: 'ساعت', symbol: 'نماد', side: 'سمت', setup: 'پلی', entry: 'ورود', stop: 'حد ضرر', target: 'هدف',
      net: 'خالص', swap: 'سواپ', commission: 'کمیسیون', adherence: 'طبق پلن', rr: 'R:R هدف',
    },
    side: { LONG: 'خرید', SHORT: 'فروش' }, afterClose: 'پس از بستن',
  },
  dayTrades: {
    summary: 'معامله‌های بستهٔ این روز',
    none: 'در این روز معاملهٔ بسته‌ای ثبت نشده است.',
    loadError: 'معامله‌ها خوانده نشد.',
  },
}

export default fa
