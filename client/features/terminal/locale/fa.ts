import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner with the day-16 plan (`FARSI_COPY_REVIEW.md` §20). The broker's names, the server and the
 * account number stay Latin and are isolated (D-163).
 */
const fa = {
  title: 'متاتریدر',
  note: 'از ترمینال خوانده شده است. هیچ‌چیز از اینجا در ژورنال ثبت نمی‌شود.',
  refresh: 'خواندن دوباره',
  reading: 'در حال خواندن ترمینال…',
  absent: {
    connector: 'متاتریدر در دسترس نیست: رابط اجرا نشده است. ژورنال بدون آن هم همان‌طور کار می‌کند.',
    terminal: 'متاتریدر در دسترس نیست: ترمینال بسته است یا وارد حساب نشده است.',
  },
  unreadable: 'رابط به شکلی پاسخ داد که این برنامه نمی‌تواند بخواند؛ برای همین چیزی نمایش داده نمی‌شود.',
  account: (number: string, company: string, server: string, currency: string): ReactNode =>
    sentence('حساب ترمینال ', ltr(number), ' · ', ltr(company), ' · ', ltr(server), ' · ', ltr(currency)),
  mode: { DEMO: 'دمو', CONTEST: 'مسابقه', REAL: 'واقعی' },
  orders: { title: 'سفارش‌های معلق', empty: 'سفارش معلقی در ترمینال نیست.' },
  positions: { title: 'پوزیشن‌های باز', empty: 'پوزیشن بازی در ترمینال نیست.' },
  ticket: 'تیکت',

  /**
   * **APPROVED by the owner, 2026-10-06** — `FARSI_COPY_REVIEW.md` §23, with his five corrections
   * applied: `مورد` for the field column, `ارزش هر واحد حرکت قیمت، هر لات` for the multiplier row,
   * `عددهای متاتریدر با هم نمی‌خوانند` for the contradiction, `بررسی‌شده روی حساب` for the login, and
   * **`نماد` rather than `ابزار` for "instrument" throughout — §22 settled the same way** (D-267).
   * §21 and the rest of §22 are still unapproved.
   *
   * Vocabulary reused from §20 and §22: `متاتریدر`, `ترمینال`, `حساب`. Symbols, currency codes and every
   * figure stay Latin and isolated (D-163).
   */
  spec: {
    title: 'مشخصات نماد',
    note: 'آنچه بروکر می‌گوید، کنار آنچه ژورنال استفاده می‌کند. تا وقتی تأیید نکنید چیزی عوض نمی‌شود.',
    columns: { field: 'مورد', broker: 'متاتریدر', journal: 'ژورنال' },
    fields: {
      price_scale: 'رقم اعشار قیمت',
      value_per_unit_minor: 'ارزش هر واحد حرکت قیمت، هر لات',
      lot_step: 'گام لات',
      min_lot: 'کوچک‌ترین لات',
    },
    // `MANUAL` now means a row a real fill confirmed, not one corrected by hand — migration 0011 makes
    // the two the same state. A change to an already-approved §23 string, **approved 2026-10-06** (§24).
    source: { SEEDED: 'دستی وارد شده', MANUAL: 'با معاملهٔ واقعی تأیید شد', MT5: 'از متاتریدر' },
    checkedAgainst: (login: string): ReactNode => sentence('بررسی‌شده روی حساب ', ltr(login)),
    confirm: 'تأیید از متاتریدر',
    refusedByFill: (ticket: string): ReactNode =>
      sentence('پوزیشن ', ltr(ticket), ' این نماد را اثبات کرده است، و معاملهٔ واقعی سندِ قوی‌تری از مشخصات است. چیزی تغییر نکرد.'),
    confirmed: 'از متاتریدر تأیید شد. هیچ عددی تغییر نکرد.',
    agrees: 'همهٔ عددها یکی است. تأیید فقط ثبت می‌کند که از کجا آمده‌اند و چیزی را عوض نمی‌کند.',
    wouldChange: (count: string): ReactNode =>
      sentence('تغییر این مقدار، ریسکِ نمایش‌دادهٔ ', ltr(count), ' کارت موجود را تغییر می‌دهد.'),
    blocked: 'امروز از این صفحه چیزی نوشته نمی‌شود. تصمیم دربارهٔ این اختلاف، خودش یک تصمیم جداست.',
    refusal: {
      unknownInstrument: (symbol: string): ReactNode =>
        sentence('ترمینال روی ', ltr(symbol), ' معامله می‌کند که در ژورنال نیست. آن را آگاهانه اضافه کنید — نمادِ شبیه، قرارداد دیگری است.'),
      profitCurrency: (profit: string, account: string): ReactNode =>
        sentence('سود این نماد به ', ltr(profit), ' پرداخت می‌شود ولی حساب به ', ltr(account), ' است؛ پس ارزشش با نرخ ارز تغییر می‌کند. عدد ثابتی برای ذخیره وجود ندارد.'),
      asymmetricTickValue: 'ارزش این نماد در یک جهت بیشتر از جهت دیگر است؛ پس عدد یکتایی برای ذخیره وجود ندارد.',
      contractSizeDisagrees: (fromTick: string, fromContract: string): ReactNode =>
        sentence('عددهای متاتریدر با هم نمی‌خوانند: از روی ارزش تیک ', ltr(fromTick), ' درمی‌آید و از روی اندازهٔ قرارداد ', ltr(fromContract), '. ژورنال حدس نمی‌زند کدام درست است.'),
    },
    absent: {
      connector: 'مشخصات خوانده نمی‌شود: رابط اجرا نشده است.',
      terminal: 'مشخصات خوانده نمی‌شود: ترمینال بسته است یا وارد حساب نشده است.',
    },
    unreadable: 'رابط به شکلی پاسخ داد که این برنامه نمی‌تواند بخواند.',
    refused: 'عددهای متاتریدر برای این نماد دقیق تبدیل نمی‌شوند؛ پس هیچ‌کدامشان استفاده نمی‌شود.',

    /**
     * **APPROVED by the owner, 2026-10-06** — `FARSI_COPY_REVIEW.md` §24, with his three corrections
     * applied: `سود/زیان` for the profit field, because a losing fill proves the multiplier just as well
     * and `-5.26` is a correct answer there; `تأییدشده با پوزیشن` for the stored evidence, which also
     * removes a typo he caught (`ابثات‌شده` for `اثبات‌شده`) and reuses the screen's own word for
     * confirming; and `تیکت پوزیشن` kept as written.
     *
     * Vocabulary reused rather than reinvented: `نماد` for instrument (D-267's ruling, never `ابزار`),
     * `متاتریدر`, `ترمینال`, `حساب`, `لات`, and `تیک` only where it means a ticket. Every figure, ticket
     * and account number stays Latin and isolated (D-163).
     */
    fill: {
      title: 'تأیید از یک معاملهٔ واقعی',
      note: 'یک معاملهٔ بسته‌شده نشان می‌دهد هر واحد حرکت قیمت چقدر می‌ارزد. یکی را وارد کنید تا ژورنال عدد خودش را با آنچه به شما پرداخت شده بسنجد — در هر صورت چیزی عوض نمی‌شود.',
      ticket: 'تیکت پوزیشن',
      volume: 'لات',
      open: 'قیمت باز شدن',
      close: 'قیمت بسته شدن',
      profit: 'سود/زیان',
      profitHint: 'سود/زیانِ خودِ معامله، نه تغییر موجودی حساب — کمیسیون جزو این عدد نیست.',
      confirm: 'تأیید با این معامله',
      confirmed: 'با یک معاملهٔ واقعی تأیید شد. هیچ عددی تغییر نکرد.',
      storedBy: (ticket: string, login: string): ReactNode =>
        sentence('تأییدشده با پوزیشن ', ltr(ticket), ' روی حساب ', ltr(login)),
      stored: (open: string, close: string, lots: string, profit: string): ReactNode =>
        sentence(ltr(lots), ' لات، ', ltr(open), ' ← ', ltr(close), '، پرداختی ', ltr(profit)),
      needsTerminal: 'متاتریدر را باز کنید و وارد همان حسابی شوید که معامله در آن انجام شده، بعد دوباره بخوانید.',
      disagrees: (predicted: string, reported: string): ReactNode =>
        sentence('این معامله با عدد ژورنال نمی‌خواند: از روی آن ', ltr(predicted), ' درمی‌آید و شما ', ltr(reported), ' وارد کردید. چیزی تغییر نکرد.'),
      flat: 'این معامله در همان قیمتی بسته شده که باز شده؛ پس چیزی برای حساب کردن نیست.',
      wrongAccount: (terminal: string, claimed: string): ReactNode =>
        sentence('متاتریدر وارد حساب ', ltr(terminal), ' است و این معامله می‌گوید ', ltr(claimed), '. اول وارد آن حساب شوید.'),
      alreadyProved: (ticket: string): ReactNode =>
        sentence('پوزیشن ', ltr(ticket), ' این نماد را اثبات کرده است. سند جایگزین نمی‌شود؛ پس چیزی تغییر نکرد.'),
      notNumber: 'این یک عدد نیست',
      tooPrecise: (decimals: number): string => `این مقدار با ${String(decimals)} رقم اعشار ثبت می‌شود`,
      notATicket: 'تیکت همان عددی است که متاتریدر نشان می‌دهد، بدون فاصله',
      notMoney: 'سود/زیان عددی مثل 5.26 است و نمی‌تواند صفر باشد',
    },
  },

  /**
   * `FARSI_COPY_REVIEW.md` §52 — its four questions **RULED by the owner, 2026-10-12** (applied in UX-5): «مشخصات نماد»
   * for a definition and «ثبت مشخصات» for defining one — never «تعریف». The rows he was not asked about are reworded
   * to that word and are still PROPOSED;
   * from approved sections: «نماد» (D-267), «متاتریدر», «ترمینال», «حساب», «ارزش تیک», «اندازهٔ قرارداد»,
   * «با هم نمی‌خوانند» (§23), «پوزیشن», «لات» (§24), «مقیاس» (§47), «فعلاً نه» (§30). An account's name is his own word.
   */
  define: {
    title: 'ثبت مشخصات',
    account: (name: string): ReactNode => sentence('مشخصات نمادهای «', name, '»، حسابِ ژورنالی که این ترمینال وارد آن است.'),
    noAccount:
      'حسابِ این ترمینال به هیچ حسابی در ژورنال وصل نیست، پس مشخصاتی برای نمایش نیست. آن را از «همگام‌سازی این روز» همان حساب وصل کنید و دوباره بخوانید.',
    none: 'این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده است. پیش از اولین معامله مشخصات یکی را همین‌جا ثبت کنید: «حجم ورود بعدی» و فرم کارت به آن نیاز دارند.',
    symbol: 'نماد',
    read: 'خواندن از متاتریدر',
    notASymbol: 'نماد 3 تا 12 حرف بزرگ و رقم است، همان‌طور که متاتریدر نشان می‌دهد.',
    offer: (symbol: string): ReactNode => sentence('ثبت مشخصات ', ltr(symbol), ' برای این حساب از متاتریدر'),
    reading: 'در حال خواندن نماد از متاتریدر…',
    question: (symbol: string, account: string): ReactNode =>
      sentence('مشخصات ', ltr(symbol), ' با این عددها برای «', account, '» ثبت شود؟ مشخصات یک بار نوشته می‌شود و بعد از آن تغییر نمی‌کند.'),
    scale: (decimals: string, scale: string): ReactNode => sentence(ltr(decimals), ' (مقیاس ', ltr(scale), ')'),
    agree: 'ارزش تیک و اندازهٔ قرارداد یکی است',
    fromTick: 'از روی ارزش تیک',
    fromContract: 'از روی اندازهٔ قرارداد',
    provedByTick: (ticket: string, value: string): ReactNode =>
      sentence('پوزیشن ', ltr(ticket), ' دقیقاً همان را پرداخت که ارزش تیک پیش‌بینی می‌کند، پس ', ltr(value), ' ذخیره می‌شود.'),
    provedByContract: (ticket: string, value: string): ReactNode =>
      sentence('پوزیشن ', ltr(ticket), ' دقیقاً همان را پرداخت که اندازهٔ قرارداد پیش‌بینی می‌کند، پس ', ltr(value), ' ذخیره می‌شود.'),
    maxLot: 'بزرگ‌ترین لات',
    broker: 'بروکر',
    brokerAccount: (server: string, login: string): ReactNode => sentence(ltr(server), ' · حساب ', ltr(login)),
    confirm: 'ثبت مشخصات این نماد',
    cancel: 'فعلاً نه',
    done: (symbol: string): ReactNode => sentence('مشخصات ', ltr(symbol), ' برای این حساب ثبت شد.'),
    failed: 'مشخصات ثبت نشد.',
    standing: (symbol: string, account: string): ReactNode =>
      sentence('«', account, '» قبلاً مشخصات ', ltr(symbol), ' را ثبت کرده است و مشخصات جایگزین نمی‌شود. چیزی تغییر نکرد.'),
    unlinked: (login: string): ReactNode =>
      sentence('متاتریدر روی حساب ', ltr(login), ' است که به هیچ حسابی در ژورنال وصل نیست، پس حسابی نیست که مشخصات این نماد برایش ثبت شود.'),
    refusal: {
      volumeBounds: (min: string, max: string): ReactNode =>
        sentence('متاتریدر بزرگ‌ترین لات را ', ltr(max), ' می‌گوید که از کوچک‌ترین لات (', ltr(min), ') کمتر است، پس چیزی ذخیره نمی‌شود.'),
      // §99 (TERM-1 item 2) — PROPOSED; «یک معاملهٔ بسته‌شده با دست‌کم … سود یا زیان» and «اولین معاملهٔ بسته‌شده خودش تأیید می‌کند — کاری لازم نیست» are his.
      needsClosedDeal: (fromTick: string, fromContract: string, least: string): ReactNode =>
        sentence(
          'عددهای متاتریدر با هم نمی‌خوانند: از روی ارزش تیک ', ltr(fromTick), ' درمی‌آید و از روی اندازهٔ قرارداد ', ltr(fromContract),
          '. فقط یک معاملهٔ بسته‌شده با دست‌کم ', ltr(least), ' سود یا زیان روی همین نماد در همین حساب نشان می‌دهد کدام درست است — اولین معاملهٔ بسته‌شده خودش تأیید می‌کند — کاری لازم نیست. تا آن وقت چیزی ذخیره نمی‌شود.',
        ),
      dealsProveNothing: (fromTick: string, fromContract: string, deals: string): ReactNode =>
        sentence(
          'از روی ارزش تیکِ متاتریدر ', ltr(fromTick), ' درمی‌آید و از روی اندازهٔ قراردادش ', ltr(fromContract), '، و ', ltr(deals),
          ' معاملهٔ بسته‌شده‌ای که خوانده شد نشان نمی‌دهد کدام درست است. چیزی ذخیره نمی‌شود.',
        ),
    },
  },
} satisfies Words<typeof en>

export default fa
