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
  orders: { title: 'سفارش‌های در انتظار', empty: 'سفارش در انتظاری در ترمینال نیست.' },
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
} satisfies Words<typeof en>

export default fa
