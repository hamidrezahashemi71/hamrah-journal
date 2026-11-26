import { CANCEL_NOTICE_WORDS } from '../../../../shared/executor/cancel-notice.ts'
import { REFUSAL_WORDS } from '../../../../shared/executor/refusal-words.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §82 — APPROVED with the EXEC-1 plan (2026-10-23); Q1, «برداشته شد» for REMOVED, is still his. «ارسال به متاتریدر», «لغو سفارش», «در انتظار پر
 * شدن», «رد شد: نزدیک‌تر از حد مجاز به قیمت», «لغو شد: قانون Q1» and «اجراکننده در متاتریدر روشن نیست» are the spec's own
 * (§4, §5). Numerals stay Latin.
 */
const fa: Words<typeof en> = {
  send: 'ارسال به متاتریدر',
  // §136 (UX-11A2 item 7, D-1035): the plan's one primary — its face beside the rocket; `send` stays its name and tooltip.
  sendFace: 'متاتریدر',
  cancelling: 'در حال لغو',
  dialogTitle: 'ارسال سفارش معلق به متاتریدر',
  confirm: 'ارسال',
  cancel: 'انصراف',
  checking: 'بررسی شرط‌ها…',
  blocked: 'با ✖ چیزی فرستاده نمی‌شود — پلن ذخیره است.',
  dry: 'اجراکننده در حالت آزمایشی (DRY_RUN) است: سفارش را بررسی می‌کند و چیزی نمی‌گذارد.',
  rows: {
    entry: 'ورود',
    sl: 'حد ضرر',
    tp: 'حد سود',
    lots: 'حجم',
    risk: 'ریسک',
    rr: 'R:R',
  },
  riskValue: (money: string, pct: string | null) => (pct === null ? money : `${money} (${pct}%)`),
  unknown: 'نامعلوم',
  fields: { symbol: 'نماد', side: 'جهت', entry: 'ورود', stop: 'حد ضرر', target: 'حد سود', lots: 'حجم' },
  gates: {
    complete: '✓ پلن کامل است',
    incomplete: (missing: string) => `✖ پلن کامل نیست: ${missing}`,
    stopSide: '✖ حد ضرر سمت اشتباه ورود است',
    targetSide: '✖ حد سود سمت اشتباه ورود است',
    notToday: (day: string) => `✖ این پلن مال ${day} است، نه امروز`,
    notOpen: '✖ این پلن باز نیست',
    awaitingTrigger: '✖ منتظر تریگر — اول «تریگر زد» را بزنید',
    rrOk: (rr: string, min: string, source: string) => `✓ R:R ${rr} — حداقل ${source} ${min}`,
    rrBelow: (rr: string, min: string, source: string) => `✖ R:R ${rr} کمتر از حداقل ${min} (${source})`,
    rrUnset: (rr: string | null) => (rr === null ? '✓ حداقل R:R تنظیم نشده' : `✓ R:R ${rr} — حداقل تنظیم نشده`),
    source: { setup: 'پلی', account: 'حساب' },
    riskOk: (risk: string, cap: string) => `✓ ریسک ${risk} در سقف هر معامله ${cap}`,
    riskAbove: (risk: string, cap: string) => `✖ ریسک پلن ${risk} بیشتر از سقف هر معامله ${cap}`,
    riskUnset: (risk: string) => `✓ ریسک ${risk} — سقف هر معامله تنظیم نشده`,
    unpriced: '✖ این نماد اینجا تعریف قیمت ندارد',
    exitCostUnknown: '✖ هزینهٔ خروج نامعلوم — هنوز کمیسیونی برای اندازه‌گیری نیست',
    budgetOk: (room: string, risk: string) => `✓ جای بودجهٔ روز ${room} برای ${risk}`,
    budgetLow: (room: string, risk: string) => `✖ جای بودجهٔ روز ${room} کمتر از ریسک پلن ${risk}`,
    budgetUnset: '✓ بودجهٔ روز تنظیم نشده',
    budgetUnknown: '✖ بودجهٔ روز نامعلوم',
    dailyLimit: '✖ حد ضرر روزانه پر شده',
    propOk: '✓ سقف‌های پراپ جا دارند',
    propUnset: '✓ قانون پراپی تنظیم نشده',
    propLow: (which: string, room: string, risk: string) => `✖ ${which}: جای ${room}، کمتر از ریسک پلن ${risk}`,
    propUnknown: (which: string) => `✖ ${which}: جای آن نامعلوم`,
    prop: { 'open-risk': 'ریسک باز پراپ', daily: 'افت روزانهٔ پراپ', total: 'افت کل پراپ' },
    dayOk: '✓ قوانین روز اجازه می‌دهند',
    dayEnded: '✖ روز تمام شده',
    moodGate: (mood: string) => `✖ قفل حال (Q1: ${mood})`,
    maxTrades: (n: number, max: number) => `✖ معاملهٔ ${String(n)} از ${String(max)} — سقف امروز پر است`,
    revenge: (until: string) => `✖ پنجرهٔ پس از زیان تا ساعت ${until} بروکر`,
    hours: '✖ بیرون از ساعت مجاز',
    nearRollover: '✖ کمتر از 15 دقیقه تا پایان روز معاملاتی',
    noLive: '✓ این پلن سفارش زنده ندارد',
    // §128 (UX-9 item 1, D-1013) — APPROVED 2026-11-20 (Q3 the shorter `planUnknown`): sent again after an unfilled end; never beside a live order or after a fill.
    resend: (how: string) => `✓ سفارش قبلی این پلن ${how} — ارسال دوباره`,
    // NOT_PLACED: §152 (EXEC-SENT-1) — «گذاشته نشد», his word of 2026-11-25 15:48.
    ended: { REMOVED: 'برداشته شد', EXPIRED: 'منقضی شد', REFUSED: 'رد شد', WOULD_PLACE: 'آزمایشی بود', UNSENT: 'فرستاده نشد', NOT_PLACED: 'گذاشته نشد' },
    planWaiting: '✖ سفارش قبلی هنوز منتظر جواب اجراکننده است — تا جوابش نیاید دوباره فرستاده نمی‌شود',
    planLive: (until: string) => `✖ سفارش این پلن در متاتریدر است (تا ${until} بروکر) — اول «لغو سفارش»`,
    planCancelling: '✖ لغو سفارش فرستاده شد — منتظر برداشته شدن',
    planUnknown: '✖ معلوم نیست سفارش قبلی گذاشته شد یا نه — در متاتریدر ببینید',
    planFilled: '✖ سفارش این پلن پر شد — پلن پرشده دوباره فرستاده نمی‌شود',
    // §152, PROPOSED (EXEC-SENT-1).
    settleRead: '✖ ژورنال پیش از ارسال دوبارهٔ این پلن یک بار دیگر متاتریدر را می‌خواند — چند ثانیه',
    siblingLive: '✖ گزینهٔ دیگر این سناریو سفارش زنده دارد',
    healthy: (mode: string, version: string) => `✓ اجراکننده روشن است (${mode}، ${version})`,
    guardStale: '✖ نگهبان این حساب را نمی‌خواند',
    heartbeatStale: '✖ اجراکننده در متاتریدر روشن نیست',
    eaDisabled: '✖ اجراکننده در متاتریدر خاموش است',
    algoOff: '✖ الگو تریدینگ در متاتریدر خاموش است (Ctrl+E)',
    wrongLogin: (login: string) => `✖ حساب دیگری در متاتریدر باز است (${login})`,
    switchOn: '✓ اجرای پلن از ژورنال روشن است',
    switchOff: '✖ اجرای پلن از ژورنال خاموش است',
    noToken: '✖ توکن تنظیم نشده',
    noLogin: '✖ این حساب لاگین متاتریدر ندارد',
    noFacts: '✖ نامعلوم — نگهبان روز را نخوانده',
  },
  status: {
    SENT: 'فرستاده شد — منتظر اجراکننده',
    UNSENT: 'فرستاده نشد — فایل درخواست نوشته نشد',
    WOULD_PLACE: 'آزمایشی: گذاشته می‌شد — چیزی در متاتریدر نیست',
    PLACED: (until: string) => `در انتظار پر شدن · تا ${until} بروکر`,
    REFUSED: (why: string) => `رد شد: ${why}`,
    REMOVED: 'برداشته شد',
    EXPIRED: 'منقضی شد',
    FILLED: 'پر شد',
  },
  cancelled: (why: string) => `لغو شد: ${why}`,
  // §128 (UX-9, his Q3) — APPROVED 2026-11-20: every send and every cancel listed on the plan, each with its own time.
  cancelledAt: (time: string, why: string) => `لغو ${time}: ${why}`,
  sentAt: (time: string) => `ارسال ${time}`,
  cancelRefused: (why: string) => `لغو رد شد: ${why}`,
  cancelOrder: 'لغو سفارش',
  // §148 (EXEC-CANCEL-1, D-1089) — APPROVED with the plan 2026-11-23 (Q-a «پاسخی نیامد», Q-b «پاسخ نداد»).
  cancelUnanswered: (time: string) => `لغو ${time} — پاسخی نیامد`,
  // §151 (EXEC-CANCEL-2, D-1100) — PROPOSED: which of the journal's tries the row's cancel is; his press refused (409).
  cancelTry: (n: string, max: string) => ` · تلاش ${n} از ${max}`,
  cancelNotNow: 'این سفارش همین حالا لغو نمی‌شود — لغوی برایش در راه است یا دیگر زنده نیست. خط پلن دوباره خوانده شد.',
  notice: {
    ...CANCEL_NOTICE_WORDS.fa,
    noAnswer: (order: string, seconds: string, why: string) =>
      `لغو سفارش ${order} تا ${seconds} ثانیه پاسخی نگرفت — ${why}. ممکن است سفارش هنوز در متاتریدر باشد: دوباره «لغو سفارش» را بزنید یا آن را در متاتریدر بردارید.`,
    whyOff: 'اجراکننده در متاتریدر روشن نیست',
    whySilent: 'متاتریدر پاسخ نداد',
  },
  /** §136 (UX-11A2 item 11, D-1036): the reason of a cancel a change of conditions made — the journal's, OWNER on the wire. */
  replacedReason: 'تغییر شرط‌ها',
  /** §136 (UX-11A2 item 11): a live order's conditions changed by one press that cancels it and sends the plan again. */
  edit: {
    open: 'تغییر شرط‌های لغو',
    line: 'سفارش فعلی لغو و همین پلن با این شرط‌ها دوباره فرستاده می‌شود؛ اگر ارسال دوباره رد شود، پلن بی‌سفارش می‌ماند.',
    press: 'لغو و ارسال دوباره',
    working: 'در حال لغو سفارش و ارسال دوباره — تا 30 ثانیه…',
    sent: 'شرط‌ها تغییر کرد — سفارش تازه فرستاده شد',
    secondRefused: 'سفارش قبلی لغو شد؛ ارسال دوباره رد شد — این پلن اکنون سفارش زنده‌ای ندارد.',
    filled: 'سفارش پیش از لغو پر شد — چیزی دوباره فرستاده نشد.',
    cancelRefused: (why: string) => `متاتریدر لغو را نپذیرفت: ${why} — سفارش همان‌طور که بود ماند.`,
    noAnswer: 'لغو نوشته شد ولی متاتریدر تا 30 ثانیه پاسخ نداد — دوباره فرستاده نشد. وقتی سفارش «برداشته شد» خواند، از «متاتریدر» بفرستید.',
    noRead: 'سفارش قبلی برداشته شد، ولی تا 30 ثانیه خواندن معامله‌های روز پس از آن نرسید — دوباره فرستاده نشد؛ از «متاتریدر» بفرستید.',
    notSent: 'سفارش قبلی لغو شد، ولی چیزی دوباره فرستاده نشد — این پلن اکنون سفارش زنده‌ای ندارد.',
    notLive: 'این سفارش دیگر زنده نیست — در این فاصله تمام شد، پر شد یا لغو شد. چیزی نوشته نشد.',
  },
  reasons: {
    OWNER: 'به دستور شما', PLAN_CLOSED: 'پلن بسته شد', GATE_R1: 'حد ضرر روزانه', GATE_R6: 'سقف معاملات روز',
    GATE_R29: 'قانون Q1', GATE_R9: 'بودجهٔ روز', DAY_END: 'پایان روز',
  },
  // The EA's refusals and the terminal's own retcodes — one table with the desktop window's (`shared/executor/refusal-words.ts`), §82.
  refusals: REFUSAL_WORDS.fa.refusals,
  terminalRefusals: REFUSAL_WORDS.fa.terminalRefusals,
  // §130 (UX-10C, D-1016) — APPROVED 2026-11-20 (Q1 one sentence for both refusals, Q2 «زیر نظر»): his cancel conditions in the send dialog, and on the card.
  conditions: {
    title: 'شرط‌های لغو',
    fromPlan: 'از پلن', // PLAN-CANCEL-1A (P2), §138, APPROVED 2026-11-20
    timeLabel: 'لغو در',
    modes: { minutes: 'دقیقه از حالا', until: 'ساعت بروکر' },
    modesLabel: 'زمان به چه شکل',
    stepUp: 'پنج دقیقه بیشتر',
    stepDown: 'پنج دقیقه کمتر',
    minutesError: 'دقیقهٔ کامل، با رقم',
    untilError: 'ساعت بروکر به شکل HH:MM',
    untilPlaceholder: 'HH:MM',
    priceLabel: 'لغو اگر Bid برسد به',
    priceNote: 'اختیاری. HamrahExecutor آن را زیر نظر دارد — متاتریدر باید باز باشد.',
    priceError: (decimals: number) => `قیمتی بالای صفر، با حداکثر ${String(decimals)} رقم اعشار`,
    rule: { GE: (price: string) => `Bid ≥ ${price}`, LE: (price: string) => `Bid ≤ ${price}` },
    rows: {
      timeOk: (time: string, minutes: number) => `✓ لغو در ساعت ${time} بروکر (${String(minutes)} دقیقه) — اگر زودتر پر نشود`,
      timeBeforeNow: (clock: string) => `✖ ساعت ${clock} گذشته — به فردا برده نمی‌شود`,
      timeTooSoon: (minutes: number) => `✖ دست‌کم ${String(minutes)} دقیقه از حالا`,
      // §136 (UX-11A2 item 6, D-1034): his time up to the trading day's end — the 60-minute ceiling is gone.
      timeAfterDay: (time: string) => `✖ دیرتر از پایان روز معاملاتی، ساعت ${time} بروکر`,
      timeNoClock: '✖ ساعت بروکر نامعلوم',
      priceOk: (rule: string) => `✓ لغو اگر ${rule} — اگر زودتر پر نشود؛ متاتریدر باید باز باشد`,
      priceEaOld: (version: string | null) => `✖ اجراکننده${version === null ? '' : `ٔ ${version}`} قیمت را زیر نظر ندارد — نسخهٔ 1.02 لازم است`,
      priceEaOff: '✖ اجراکننده روشن نیست — قیمت زیر نظر نیست',
      priceNoBid: '✖ Bid تازه‌ای از متاتریدر نیست — جهت شرط معلوم نمی‌شود',
      priceAtBid: (price: string) => `✖ Bid همین حالا ${price} است`,
      priceSide: '✖ این سطح سمت ورود است — یا سفارش هرگز پر نمی‌شود یا شرط هرگز لغو نمی‌کند',
      // §136 (UX-11A2 item 11, D-1036): a change's second half — the Bid crossed his level since the press.
      priceSideMoved: (price: string) => `✖ Bid از زمان فشار شما از ${price} گذشته — همین سطح از سمت دیگر لغو می‌کرد`,
    },
    /** §136 (UX-11A2 item 6, D-1034): what the order's life runs into — said, never a refusal. */
    warn: {
      news: (windows: string) => `⚠ تا آن زمان از پنجرهٔ خبر مهم می‌گذرد: ${windows}`,
      newsWindow: (from: string, to: string, names: string) => `${from}–${to} بروکر (${names})`,
      hours: (time: string) => `⚠ پس از پایان ساعت‌های مجاز شما، ${time}، هم منتظر می‌ماند`,
    },
    kind: {
      SPECIFIED: 'لغو زمانی با خود بروکر — حتی با متاتریدر بسته',
      DAY: 'لغو زمانی با اجراکننده وقتی متاتریدر باز است؛ اگر بسته باشد، بروکر در پایان روز معاملاتی برمی‌دارد',
      GTC: 'لغو زمانی فقط با اجراکننده — متاتریدر باید باز بماند؛ بروکر برنمی‌دارد',
      unknown: 'نوع لغو زمانی نامعلوم — اجراکنندهٔ 1.02 آن را می‌گوید',
    },
  },
  card: {
    priceCancel: (rule: string) => ` · لغو اگر ${rule}`,
    notWatchedOld: (version: string) => `✖ قیمت لغو زیر نظر نیست — اجراکنندهٔ ${version}`,
    notWatchedOff: '✖ قیمت لغو زیر نظر نیست — اجراکننده روشن نیست',
    removedPrice: (price: string, time: string) => `برداشته شد: Bid به ${price} رسید · ${time} بروکر`,
    endedAt: (time: string) => ` · ${time} بروکر`,
  },
  /** PLAN-2 (§88): «اصلاح» روی ردیف ✖ پنجرهٔ ارسال، و ردیف‌های زندهٔ فرم پلن. */
  fix: 'اصلاح',
  planGates: {
    notJudged: 'نگهبان این حساب را همین حالا نمی‌سنجد؛ قانون‌های روز هنگام ارسال سنجیده می‌شوند.',
    warnOnly: 'اینجا ✖ فقط هشدار است — پلن ذخیره می‌شود، ارسال نه.',
    lotsAtCap: (lots: string) => `با ${lots} لات زیر سقف می‌ماند.`,
  },
  retcode: REFUSAL_WORDS.fa.retcode,
  settings: {
    title: 'اجرای پلن',
    intro: 'یک پلن ذخیره‌شده با فشار شما به‌صورت یک سفارش معلق به متاتریدر فرستاده می‌شود. ژورنال فقط فایل درخواست می‌نویسد؛ HamrahExecutor در متاتریدر آن را می‌گذارد — اول آزمایشی (DRY_RUN).',
    switch: 'اجرای پلن از ژورنال',
    switchHint: 'پیش‌فرض خاموش. فقط وقتی روشن کنید که پراپ تأیید کرده EA سفارش‌گذار مجاز است.',
    // UX-11 item 14 (§135 APPROVED 2026-11-20): the lapse rule's minutes, in place of the morning sweep's «پلن‌های باز دیروز».
    lapse: 'بستن خودکار پلن فرستاده‌نشده (دقیقه)',
    lapseNote: 'پس از نوشتن، آخرین ویرایش یا تریگر. پلن پرپ تا پایان روز معاملاتی؛ پلنی با «خروج تا» در همان ساعت؛ پلنی که سفارشش تمام شد، 15 دقیقه بعد.',
    lapseError: 'عددی صحیح از 15 تا 720',
    heartbeat: (mode: string, on: boolean, version: string, seconds: number) => `اجراکننده: ${mode} · ${on ? 'روشن' : 'خاموش'} · نسخه ${version} · ${String(seconds)} ثانیه پیش`,
    heartbeatNone: 'اجراکننده در متاتریدر روشن نیست',
    token: 'توکن مشترک با اجراکننده',
    // §95 — APPROVED 2026-10-29 (UX-6B).
    tokenTitle: 'اجراکنندهٔ پلن (متاتریدر)',
    tokenHint: '16 تا 64 حرف، رقم، - یا _. همین مقدار در ورودی Token اکسپرت هم می‌رود. بیرون از ژورنال نگه داشته می‌شود، در هیچ پشتیبانی نیست.',
    tokenSet: (last4: string) => `توکن تنظیم شده (…${last4}). برای جایگزینی، توکن تازه بنویسید.`,
    tokenSave: 'ذخیرهٔ توکن',
    tokenSaved: 'توکن ذخیره شد.',
    tokenError: 'توکن ذخیره نشد: 16 تا 64 حرف، رقم، - یا _.',
    saveError: 'ذخیره نشد.',
    loadError: 'تنظیمات اجرای این حساب خوانده نشد.',
  },
}

export default fa
