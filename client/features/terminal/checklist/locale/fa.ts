import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §99 — **PROPOSED, for the owner's ruling** (TERM-1). His words, verbatim from his brief of
 * 2026-10-30: «آیا همه‌چیز وصل است؟», «تأییدشده», «در انتظار اولین معامله», «ناسازگار — یک سؤال», «تأییدشده با
 * معاملهٔ واقعی روی حساب … · تیکت …», «اولین معاملهٔ بسته‌شده خودش تأیید می‌کند — کاری لازم نیست», «یک معاملهٔ بسته‌شده
 * با دست‌کم … سود یا زیان», «نماد این حساب هنوز ثبت نشده», and his plan-mode ruling «با معاملهٔ بعدی دوباره بسنجم؟».
 * The rest proposed. Figures, logins, tickets and symbols Latin and isolated (UX rule 5).
 */
const words: Words<typeof en> = {
  title: 'آیا همه‌چیز وصل است؟',
  label: {
    account: 'حساب',
    algo: 'معاملهٔ خودکار (Algo Trading)',
    recorder: 'ثبت‌کننده',
    executor: 'اجراکنندهٔ پلن',
    instrument: 'نماد',
    positions: 'پوزیشن‌ها',
  },
  units: { s: 'ثانیه', min: 'دقیقه', h: 'ساعت' },
  account: {
    unread: 'متاتریدر خوانده نشد.',
    unbound: (login: string): ReactNode => sentence('حساب ترمینال ', ltr(login), ' به هیچ حسابی در ژورنال وصل نیست.'),
    other: (login: string, bound: string, asked: string): ReactNode =>
      sentence('ترمینال روی ', ltr(login), ' («', bound, '») است، نه «', asked, '». در متاتریدر وارد آن شوید.'),
    currency: (terminal: string, journal: string): ReactNode => sentence('ارز ترمینال ', ltr(terminal), ' است و ارز حساب ژورنال ', ltr(journal), '.'),
    ok: (login: string, server: string, currency: string, name: string): ReactNode => sentence(ltr(`${login} · ${server} · ${currency}`), ' — «', name, '»'),
  },
  algo: {
    on: 'روشن',
    off: 'خاموش — در متاتریدر Ctrl+E را بزنید.',
    unknown: 'نامعلوم — اجراکنندهٔ پلن پاسخ نمی‌دهد.',
  },
  recorder: {
    answering: (ago: string): ReactNode => sentence('پاسخ می‌دهد · ', ltr(ago), ' پیش'),
    silent: (ago: string): ReactNode => sentence('پاسخ نمی‌دهد · آخرین بار ', ltr(ago), ' پیش'),
    never: 'روی این حساب هرگز دیده نشده — HamrahRecorder را روی یک چارت بگذارید.',
    unknown: 'نامعلوم — ضربان آن خوانده نشد.',
  },
  executor: {
    ok: (version: string, mode: string): ReactNode => sentence(ltr(`${version} · ${mode}`), ' · توکن تنظیم شده'),
    stale: (ago: string): ReactNode => sentence('پاسخ نمی‌دهد · آخرین بار ', ltr(ago), ' پیش'),
    never: 'روی این حساب هرگز دیده نشده — HamrahExecutor را روی یک چارت بگذارید.',
    'no-token': 'توکنی تنظیم نشده است.',
    unknown: 'نامعلوم — خوانده نشد.',
  },
  instrument: {
    confirmed: (symbol: string): ReactNode => sentence(ltr(symbol), ': تأییدشده'),
    provenance: (login: string, ticket: string): ReactNode => sentence('تأییدشده با معاملهٔ واقعی روی حساب ', ltr(login), ' · تیکت ', ltr(ticket)),
    byTerminal: (symbol: string): ReactNode => sentence(ltr(symbol), ': تأییدشده — مشخصات خود متاتریدر با هم می‌خوانند'),
    waiting: (symbol: string): ReactNode => sentence(ltr(symbol), ': در انتظار اولین معامله'),
    waitingNone: 'در انتظار اولین معامله',
    firstTrade: (least: string): ReactNode =>
      sentence('اولین معاملهٔ بسته‌شده خودش تأیید می‌کند — کاری لازم نیست. یک معاملهٔ بسته‌شده با دست‌کم ', ltr(least), ' سود یا زیان لازم است.'),
    refused: {
      digits: (login: string): ReactNode => sentence('تأیید حساب ', ltr(login), ' به کار نرفت: این حساب نماد را با رقم اعشار دیگری نشان می‌دهد.'),
      contract: (login: string): ReactNode => sentence('تأیید حساب ', ltr(login), ' به کار نرفت: اندازهٔ قرارداد این حساب فرق دارد.'),
      'sources-disagree': (login: string): ReactNode => sentence('تأیید حساب ', ltr(login), ' به کار نرفت: حساب‌های این سرور با هم یکی نیستند.'),
      'not-proved': (login: string): ReactNode => sentence('تأیید حساب ', ltr(login), ' به کار نرفت: معاملهٔ آن عدد این حساب را ثابت نمی‌کند.'),
    },
    fromWork: 'از ژورنال کار',
    refusedFromWork: {
      digits: 'از ژورنال کار نیامد: تعداد رقم اعشار با شبیه‌ساز فرق دارد.',
      contract: 'از ژورنال کار نیامد: اندازهٔ قرارداد با شبیه‌ساز فرق دارد.',
      'sources-disagree': 'از ژورنال کار نیامد: حساب‌های ژورنال کار با هم یکی نیستند.',
      'not-proved': 'از ژورنال کار نیامد: معاملهٔ ژورنال کار با مشخصات شبیه‌ساز جور درنمی‌آید.',
    },
    mismatch: (symbol: string): ReactNode => sentence(ltr(symbol), ': ناسازگار — یک سؤال'),
    unproved: (ticket: string, predicted: string, paid: string): ReactNode =>
      sentence('معاملهٔ ', ltr(ticket), ' ', ltr(paid), ' پرداخت کرد؛ عددها ', ltr(predicted), ' را پیش‌بینی می‌کنند.'),
    ask: 'با معاملهٔ بعدی دوباره بسنجم؟',
    yes: 'بله',
    setAsideFailed: 'کنار گذاشته نشد.',
    hint: 'متاتریدر ارزش یک نماد را از دو راه می‌گوید — از ارزش تیک و از اندازهٔ قرارداد — و در بعضی بروکرها این دو ده برابر فرق دارند. ژورنال هیچ‌کدام را ثبت نمی‌کند تا یک معاملهٔ بسته‌شدهٔ واقعی دقیقاً همان را بپردازد که یکی از آن دو پیش‌بینی می‌کند.',
    or: ' یا ',
  },
  positions: (positions: string, orders: string): ReactNode => sentence(ltr(positions), ' باز · ', ltr(orders), ' در انتظار'),
  confirmed: (symbol: string, login: string, ticket: string): ReactNode =>
    sentence(ltr(symbol), ' خودش تأیید شد — معاملهٔ واقعی روی حساب ', ltr(login), ' · تیکت ', ltr(ticket), '.'),
  settings: { account: 'تنظیمات ← حساب', connections: 'تنظیمات ← اتصال‌ها' },
  rootCause: {
    line: 'نماد این حساب هنوز ثبت نشده',
    open: 'باز کردن فهرست بررسی',
  },
}

export default words
