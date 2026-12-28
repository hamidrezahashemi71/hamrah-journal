import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './gates-en.ts'
import type { RrOfHalves } from './gates-en.ts'

const rrOfHalves = ({ first, second, average }: RrOfHalves): readonly ReactNode[] => [ltr('R:R'), ' نیمهٔ اول ', ltr(first), '، دوم ', ltr(second), ...(average === null ? [] : [' (میانگین ', ltr(average), ')'])]

/** The send dialog's ten rows, S1–S10 (`gates-en.ts`) — `FARSI_COPY_REVIEW.md` §82, APPROVED; each later row names its own section. */
const gates: Words<typeof en> = {
  complete: '✓ پلن کامل است',
  incomplete: (missing: string) => `✖ پلن کامل نیست: ${missing}`,
  stopSide: '✖ حد ضرر سمت اشتباه ورود است',
  targetSide: '✖ حد سود سمت اشتباه ورود است',
  notToday: (day: string) => `✖ این پلن مال ${day} است، نه امروز`,
  notOpen: '✖ این پلن باز نیست',
  awaitingTrigger: '✖ منتظر تریگر — اول «تریگر زد» را بزنید',
  rrOk: (rr: string, min: string, source: string): ReactNode => sentence('✓ ', ltr(`R:R ${rr}`), ` — حداقل ${source} `, ltr(min)),
  rrBelow: (rr: string, min: string, source: string): ReactNode => sentence('✖ ', ltr(`R:R ${rr}`), ' کمتر از حداقل ', ltr(min), ` (${source})`),
  rrUnset: (rr: string | null): ReactNode => (rr === null ? '✓ حداقل R:R تنظیم نشده' : sentence('✓ ', ltr(`R:R ${rr}`), ' — حداقل تنظیم نشده')),
  // §184 (PLAN-PARTS-2, D-1237) — APPROVED 2026-12-26: a two-target plan's halves; its R:R line is the plan's own (SCAN-2_PLAN §P2).
  half: { 1: 'نیمهٔ اول', 2: 'نیمهٔ دوم' },
  target2Side: '✖ هدف دوم دورتر از حد سود نیست',
  halfEmpty: (half: string) => `✖ ${half} حجم ندارد`,
  halfBelowMin: (half: string, lots: string, min: string): ReactNode => sentence(`✖ حجم ${half} `, ltr(lots), ' کمتر از حداقل لات ', ltr(min)),
  halfOffStep: (half: string, lots: string, step: string): ReactNode => sentence(`✖ حجم ${half} `, ltr(lots), ' روی گام لات ', ltr(step), ' نیست'),
  rrPartsOk: (rr: RrOfHalves, min: string, source: string): ReactNode => sentence('✓ ', ...rrOfHalves(rr), ` — حداقل ${source} `, ltr(min)),
  rrPartsBelow: (rr: RrOfHalves, min: string, source: string): ReactNode => sentence('✖ ', ...rrOfHalves(rr), ' — هر نیمه باید به حداقل ', ltr(min), ` برسد (${source})`),
  rrPartsUnset: (rr: RrOfHalves): ReactNode => sentence('✓ ', ...rrOfHalves(rr), ' — حداقل تنظیم نشده'),
  source: { setup: 'پلی', account: 'حساب' },
  riskOk: (risk: string, cap: string): ReactNode => sentence('✓ ریسک ', ltr(risk), ' در سقف هر معامله ', ltr(cap)),
  riskAbove: (risk: string, cap: string): ReactNode => sentence('✖ ریسک پلن ', ltr(risk), ' بیشتر از سقف هر معامله ', ltr(cap)),
  riskUnset: (risk: string): ReactNode => sentence('✓ ریسک ', ltr(risk), ' — سقف هر معامله تنظیم نشده'),
  riskAboveSymbol: (distance: string, symbol: string, cap: string): ReactNode => sentence('✖ تا حد ضرر ', ltr(distance), '، بیشتر از سقف هر معاملهٔ ', ltr(symbol), ' ', ltr(cap)),
  riskOkSymbol: (distance: string, symbol: string, cap: string, full: string, limit: string | null): ReactNode => (limit === null
    ? sentence('✓ تا حد ضرر ', ltr(distance), ' در سقف ', ltr(symbol), ' ', ltr(cap))
    : sentence('✓ تا حد ضرر ', ltr(distance), ' در سقف ', ltr(symbol), ' ', ltr(cap), '؛ با کمیسیون ', ltr(full), ' در سقف حساب ', ltr(limit))),
  unpriced: '✖ این نماد اینجا تعریف قیمت ندارد',
  exitCostUnknown: '✖ هزینهٔ خروج نامعلوم — هنوز کمیسیونی برای اندازه‌گیری نیست',
  budgetOk: (room: string, risk: string): ReactNode => sentence('✓ جای بودجهٔ روز ', ltr(room), ' برای ', ltr(risk)),
  budgetLow: (room: string, risk: string): ReactNode => sentence('✖ جای بودجهٔ روز ', ltr(room), ' کمتر از ریسک پلن ', ltr(risk)),
  budgetUnset: '✓ بودجهٔ روز تنظیم نشده',
  budgetUnknown: '✖ بودجهٔ روز نامعلوم',
  // RISK-FRAME-1 session 2 (D-1209) — FARSI §178 rows 10–16, APPROVED 2026-12-17 22:35.
  symbolLow: (symbol: string, room: string, risk: string): ReactNode => sentence('✖ جای امروزِ ', ltr(symbol), ' ', ltr(room), '، کمتر از ریسک پلن ', ltr(risk)),
  pendingLow: (n: number, sum: string, risk: string, limit: string): ReactNode => sentence(`✖ ریسک باز با ${String(n)} سفارش معلق: `, ltr(sum), ' + این پلن ', ltr(risk), ' بیشتر از سقف ', ltr(limit)),
  pendingUnread: '✖ نامعلوم — سفارش‌های معلق از متاتریدر خوانده نشد',
  pendingNoStop: (ticket: string): ReactNode => sentence('✖ نامعلوم — سفارش معلق ', ltr(ticket), ' حد ضرر ندارد'),
  pendingUnpriced: (symbol: string): ReactNode => sentence('✖ نامعلوم — نماد ', ltr(symbol), ' اینجا تعریف قیمت ندارد'),
  pendingScale: (ticket: string, symbol: string): ReactNode => sentence('✖ نامعلوم — مقیاس قیمت سفارش ', ltr(ticket), ' با تعریف ', ltr(symbol), ' یکی نیست'),
  positionsMoved: '✖ نامعلوم — پوزیشنی پس از آخرین خواندن نگهبان باز شده؛ چند ثانیهٔ دیگر دوباره باز کنید',
  // S10 (D-1209) — FARSI §178 rows 18–20, APPROVED 2026-12-17 22:35; the sides are the existing «خرید» / «فروش».
  stackOk: (side: string, symbol: string): ReactNode => sentence(`✓ پله یا سفارش ${side} `, ltr(symbol), ' پیش از سربه‌سر نیست'),
  legBeforeBe: (side: string, symbol: string, ticket: string): ReactNode => sentence(`✖ پلهٔ ${side} `, ltr(symbol), ' (', ltr(ticket), ') هنوز سربه‌سر نشده'),
  orderLive: (side: string, symbol: string, ticket: string): ReactNode => sentence(`✖ سفارش ${side} `, ltr(symbol), ' زنده است (', ltr(ticket), ') — تا سربه‌سر، یک پله'),
  sides: { LONG: 'خرید', SHORT: 'فروش' },
  sidesTitle: { LONG: 'خرید', SHORT: 'فروش' },
  dailyLimit: '✖ حد ضرر روزانه پر شده',
  propOk: '✓ سقف‌های پراپ جا دارند',
  propUnset: '✓ قانون پراپی تنظیم نشده',
  propLow: (which: string, room: string, risk: string): ReactNode => sentence(`✖ ${which}: جای `, ltr(room), '، کمتر از ریسک پلن ', ltr(risk)),
  propUnknown: (which: string) => `✖ ${which}: جای آن نامعلوم`,
  prop: { 'open-risk': 'ریسک باز پراپ', daily: 'افت روزانهٔ پراپ', total: 'افت کل پراپ' },
  dayOk: '✓ قوانین روز اجازه می‌دهند',
  dayEnded: '✖ روز تمام شده',
  paused: (until: string) => `✖ روز در مکث است — تا ${until} بروکر`, // APPROVED 2026-12-02 — FARSI_COPY_REVIEW §156 row 2
  pausedOpen: '✖ روز در مکث است — تا ادامهٔ شما',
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
  // §152 string 6 (EXEC-SENT-1), APPROVED 2026-11-30 — in place of §128's.
  planWaiting: (time: string) => `✖ اجراکننده از ${time} جواب نداده — اگر متاتریدر بسته است بازش کنید؛ با روشن شدنش جواب می‌آید`,
  planLive: (until: string) => `✖ سفارش این پلن در متاتریدر است (تا ${until} بروکر) — اول «لغو سفارش»`,
  planCancelling: '✖ لغو سفارش فرستاده شد — منتظر برداشته شدن',
  // §152 string 1 (EXEC-SENT-1), APPROVED 2026-11-30 — in place of §128's; his two presses are under it.
  planUnknown: (why: string, read: string) => `✖ متاتریدر جواب روشنی نداد (${why}) — شاید سفارش گذاشته شده باشد. ژورنال دنبالش می‌گردد (${read}).`,
  planFilled: '✖ سفارش این پلن پر شد — پلن پرشده دوباره فرستاده نمی‌شود',
  // §152, APPROVED (EXEC-SENT-1).
  settleRead: '✖ ژورنال پیش از ارسال دوبارهٔ این پلن یک بار دیگر متاتریدر را می‌خواند — چند ثانیه',
  siblingLive: '✖ گزینهٔ دیگر این سناریو سفارش زنده دارد',
  // FARSI_COPY_REVIEW §191 A1–A3 (D-1273), APPROVED 2026-12-28.
  siblingFilled: '✖ گزینهٔ دیگر این سناریو پر شده است',
  siblingUnread: '✖ سفارش گزینهٔ دیگر این سناریو تمام شده و معامله‌های متاتریدر هنوز پس از آن خوانده نشده — چند ثانیه صبر کنید',
  byHand: '✖ این پلن «دستی گذاشتم» دارد — شاید سفارش خودتان در متاتریدر باشد',
  // §191 A4, A5 (D-1274) — PROPOSED.
  ticketed: '✖ این پلن تیکت متاتریدر دارد — سفارش یا پوزیشن خودش آنجا هست یا بوده است',
  siblingByHand: '✖ گزینهٔ دیگر این سناریو «دستی گذاشتم» دارد — شاید سفارش خودتان در متاتریدر باشد',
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
}

export default gates
