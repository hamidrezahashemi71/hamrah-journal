import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §33 (day 23B-2) — **APPROVED by the owner, 2026-10-08** (23B-3): «تطبیق», «یکی است» and «کارمزد»
 * (a broker's fee, kept apart from «کمیسیون»), and every row as proposed. Vocabulary reused from approved
 * sections: `متاتریدر`, `ژورنال`, `ترمینال` (§20, §22), `همگام‌سازی`, `معاملهٔ ورود` (§29), `ساعت بروکر` (§28), `تیک`
 * (§30). New: «تطبیق» for reconcile, «اختلاف» for the difference, «واریز» and «برداشت» for deposit and withdrawal.
 */
const fa: Words<typeof en> = {
  reconciled: '✅ با متاتریدر یکی است',
  differs: (difference: string): ReactNode => sentence('⚠ اختلاف با متاتریدر: ', ltr(difference)),
  cannot: 'تطبیق ممکن نیست',
  unavailable: {
    connector: 'رابط متاتریدر اجرا نیست',
    terminal: 'متاتریدر باز نیست',
    unreadable: 'پاسخ متاتریدر خوانده نشد',
    mismatched: (login: string): ReactNode => sentence('ترمینال روی حساب ', ltr(login), ' است، نه حساب این ژورنال'),
  },
  syncMissing: 'همگام‌سازی آنچه جا مانده',
  title: 'تطبیق با متاتریدر',
  figures: (journal: string, mt5: string): ReactNode => sentence('ژورنال ', ltr(journal), ' · متاتریدر ', ltr(mt5)),
  causesTitle: 'چرا فرق دارند',

  unsynced: (hashtag: string, ticket: string, day: string, amount: string): ReactNode =>
    sentence(ltr(hashtag), ' ', ltr(ticket), ' روز ', ltr(day), ' هنوز در ژورنال نیست (', ltr(amount), ').'),
  heldBack: {
    twin: 'کارتی که خودتان نوشته‌اید شاید همین باشد، پس تیک نخورده — کارت شما می‌ماند.',
    deleted: 'کارتی را که این را داشت حذف کرده‌اید، پس تیک نخورده.',
    openingUnrecorded: (hashtag: string): ReactNode => sentence('معاملهٔ ورودش در هیچ ', ltr(hashtag), ' نیست، پس تیک نخورده.'),
    tradeRowSkipped: (hashtag: string): ReactNode => sentence('همراه ردیف ', ltr(hashtag), ' خودش است که تیک نخورده.'),
    // §35, PROPOSED (23B-4).
    openingSum: 'پیش از نخستین معاملهٔ شماست و این واریز و برداشت‌ها با موجودی اولیه جور درنمی‌آیند، پس تیک نخورده — شاید موجودی اولیه آن را از قبل داشته باشد.',
  },
  refused: (ticket: string, amount: string, why: ReactNode): ReactNode =>
    sentence(ltr(ticket), ' (', ltr(amount), ') را ژورنال ثبت نمی‌کند: ', why, '.'),
  refusedWhy: {
    unknownSymbol: 'نمادش در ژورنال نیست',
    fee: 'کارمزدی دارد که ژورنال ستونی برایش ندارد',
    reversal: 'یک معاملهٔ برگشتی (INOUT) است',
    other: (reason: string): ReactNode => ltr(reason),
  },
  deposit: (amount: string, time: string, ticket: string): ReactNode =>
    sentence('واریز ', ltr(amount), ' در ساعت بروکر ', ltr(time), ' (', ltr(ticket), ') هنوز در ژورنال نیست.'),
  withdrawal: (amount: string, time: string, ticket: string): ReactNode =>
    sentence('برداشت ', ltr(amount), ' در ساعت بروکر ', ltr(time), ' (', ltr(ticket), ') هنوز در ژورنال نیست.'),
  resultDiffers: (hashtag: string, ticket: string, recorded: string, deal: string): ReactNode =>
    sentence(ltr(hashtag), ' شما برای ', ltr(ticket), ' می‌گوید ', ltr(recorded), '؛ معامله می‌گوید ', ltr(deal), '. مقدار شما می‌ماند.'),
  unexplained: (amount: string): ReactNode => sentence('توضیح داده نشده با هیچ‌کدام: ', ltr(amount), '.'),
  allExplained: 'این‌ها همهٔ اختلاف را توضیح می‌دهند.',
  causesUnknown: {
    history: 'تاریخچهٔ متاتریدر خوانده نشد، پس دلیل‌ها معلوم نیست.',
    clock: 'ساعت بروکر سنجیده نشد، پس معامله‌ها را نمی‌شود روی روزشان گذاشت.',
  },
}

export default fa
