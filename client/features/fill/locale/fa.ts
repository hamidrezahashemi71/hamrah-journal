import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * **PROPOSED, awaiting the owner's ruling** — `FARSI_COPY_REVIEW.md` §22. Written after §1–§20's review,
 * so under the standing rule it goes on that list rather than being treated as settled. §21's twelve
 * (day 17) are still unapproved too. **Correct anything in §22 and this file follows.**
 *
 * **One of §22's questions is settled**: question 2, `ابزار` vs `نماد` for "instrument", ruled `نماد` on
 * 2026-10-06 and applied to `unknownSymbol` below (D-267). The rest of §22 still awaits him.
 *
 * Vocabulary reused rather than reinvented: `متاتریدر`, `ترمینال`, `حساب`, `تیکت` from §20's terminal page;
 * `پلن` is the hashtag `#plan` and stays Latin wherever the tag itself is shown.
 *
 * Every figure — account numbers, symbols, price scales — stays Latin and is isolated with `ltr` (D-163),
 * because a broker's symbol read backwards is a different symbol.
 */
const fa = {
  open: 'پر کردن از متاتریدر',
  /** **Neutral since 21C, and the owner's ruling of 2026-10-07** (§25a): the panel fills trades too. */
  title: 'از متاتریدر',
  close: 'بستن',
  refresh: 'خواندن دوباره',
  reading: 'در حال خواندن ترمینال…',

  fill: 'پر کردن پلن',
  empty: 'چیزی برای پر کردن در ترمینال نیست: نه سفارش در انتظاری هست و نه پوزیشن بازی.',

  accountMismatch: (journalNumber: string, terminalNumber: string): ReactNode =>
    sentence(
      'این حساب ژورنال، حساب ',
      ltr(journalNumber),
      ' است. ترمینال با حساب ',
      ltr(terminalNumber),
      ' وارد شده است، پس هیچ‌چیز از اینجا در آن ثبت نمی‌شود. اگر بروکرتان را عوض کرده‌اید، حساب را باز کنید و شمارهٔ حساب متاتریدرش را تغییر دهید.',
    ),

  bind: {
    question: (accountName: string, company: string, terminalNumber: string): ReactNode =>
      sentence(
        '«',
        accountName,
        '» به حساب ',
        ltr(terminalNumber),
        ' در ',
        ltr(company),
        ' وصل شود؟ پلن‌هایی که از ترمینال پر می‌شوند با همین حساب سنجیده می‌شوند.',
      ),
    confirm: 'وصل کردن این حساب',
    cancel: 'فعلاً نه',
    failed: 'این حساب وصل نشد، پس چیزی پر نشد.',
  },

  /**
   * `نماد`, not `ابزار` — **§22's question 2, settled by the owner on 2026-10-06** along with §23, which
   * had quietly picked `نماد` for the same word (D-267). Both screens now say it the same way.
   */
  unknownSymbol: (symbol: string): ReactNode =>
    sentence(ltr(symbol), ' در این ژورنال نمادی نیست، پس قیمت‌هایش خوانده نمی‌شود. چیزی پر نشد.'),

  scaleMismatch: (symbol: string, terminalScale: string, journalScale: string): ReactNode =>
    sentence(
      'ترمینال قیمت ',
      ltr(symbol),
      ' را با مقیاس ',
      ltr(terminalScale),
      ' می‌دهد و این ژورنال از ',
      ltr(journalScale),
      ' استفاده می‌کند. پر کردنش همهٔ قیمت‌ها را به همان اندازه غلط می‌کند، پس چیزی پر نشد.',
    ),

  /** **«و زمان» برداشته شد در 21C** (§25a, proposed): زمانِ یک معاملهٔ ثبت‌شده از خود بروکر می‌آید. */
  note: 'عددها از ترمینال می‌آیند. تایم‌فریم و دلیل شما را خودتان می‌نویسید.',

  /**
   * **The `#trade` half — APPROVED by the owner on 2026-10-07** (`FARSI_COPY_REVIEW.md` §25), with three
   * corrections applied below and marked where they landed, and `معامله‌های انجام‌شده` kept as proposed
   * (§25's question 1, answered). §22 and §21 are still awaiting him.
   *
   * Vocabulary reused rather than reinvented: `نماد` for instrument (D-267), `تیکت`, `ترمینال`,
   * `متاتریدر` from §20 and §22. `#trade` stays Latin wherever the tag itself is shown, as `#plan` does.
   *
   * Every figure — tickets, symbols, counts, minor units — stays Latin and is isolated with `ltr`
   * (D-163): a ticket read backwards is a different ticket.
   */
  deals: {
    title: 'معامله‌های انجام‌شده',
    fill: 'ثبت این معامله',
    empty: 'برای این روز معاملهٔ انجام‌شده‌ای در ترمینال نیست.',

    /** The owner's wording, 2026-10-07 — §25 question 2, settled: `واریز و برداشت` names them directly. */
    omitted: (count: string): ReactNode =>
      sentence(ltr(count), ' ردیف واریز و برداشت نشان داده نشده؛ این‌ها معامله نیستند.'),

    /** The owner's last clause, 2026-10-07: the entry row is named as *this position's*. */
    notAnOpening: (symbol: string): ReactNode =>
      sentence(
        'این سمت بستن یک پوزیشن ',
        ltr(symbol),
        ' است، نه ورود آن. بعداً کارت نتیجه از آن پر می‌شود؛ ردیف ورودِ همین پوزیشن، بالاتر یا پایین‌تر در همین فهرست است.',
      ),

    /** The owner's ruling, 2026-10-07: the fee reads in dollars, not `به یکای خرد`. */
    feeCharged: (fee: string): ReactNode =>
      sentence(
        'بروکر روی این معامله کارمزدی گرفته (',
        ltr(fee),
        ') و این ژورنال جایی برای ثبتش ندارد، پس چیزی پر نشد. این معامله را دستی ثبت کنید.',
      ),

    alreadyRecorded: (ticket: string): ReactNode =>
      sentence(ltr(ticket), ' همین حالا روی یک #trade در این حساب هست، پس دوباره ثبت نمی‌شود.'),

    clockUnmeasurable:
      'ساعت بروکر همین حالا اندازه‌گیری نشد، پس این معامله‌ها با زمان خودتان باز می‌شوند، نه زمان بروکر. مهر زمانی خود بروکر روی هر ردیف نشان داده شده و با کارت ذخیره می‌شود.',
    // §38, approved 2026-10-10 (D-380).
    clockFrom: (day: string, offset: string) =>
      `بازار بسته است، پس ساعت بروکر الان سنجیده نشد. این معامله‌ها با اختلاف ساعتی که ${day} سنجیده شد (${offset}) باز می‌شوند و هر کدام «ساعت فرضی» خورده‌اند — زمان‌ها را بررسی کنید.`,
    // PROPOSED (FARSI_COPY_REVIEW §34) — «اختلاف ساعت» as approved in §35.
    clockAssumed: 'ساعت بروکر برای این تاریخ سنجیده نشده، پس این معامله با اختلاف ساعتِ تاریخ دیگری باز می‌شود — زمانش را بررسی کنید.',
  },
} satisfies Words<typeof en>

export default fa
