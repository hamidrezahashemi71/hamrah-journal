import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §29 — **APPROVED by the owner, 2026-10-08**: «همگام‌سازی» for sync, a closing deal is
 * «معاملهٔ خروج» and an opening deal «معاملهٔ ورود». §30 (day 23B-1) — **APPROVED by the owner, 2026-10-08**:
 * the link to a card he typed, and a card he deleted; skip is «فعلاً نه», as in the fill panel.
 * Vocabulary reused from approved sections: `متاتریدر`, `ترمینال`, `پلن` (§20, §22), `معامله`, `کمیسیون`, `سواپ`,
 * `ساعت بروکر` (§28), `خواندن دوباره`, `بستن`. Tickets, times and symbols stay Latin and isolated.
 */
const fa: Words<typeof en> = {
  open: 'همگام‌سازی این روز',
  title: 'همگام‌سازی این روز با متاتریدر',
  close: 'بستن',
  refresh: 'خواندن دوباره',
  reading: 'در حال خواندن ترمینال…',
  note: 'تا تأیید نکنید چیزی نوشته نمی‌شود. یادداشت، تایم‌فریم و تصویرها را خودتان اضافه می‌کنید.',

  write: (count: number) => `نوشتن ${String(count)} کارت`,
  confirm: (writes: number, links: number) =>
    writes === 0 ? `وصل کردن ${String(links)} کارت` : `نوشتن ${String(writes)} کارت · وصل کردن ${String(links)}`,
  writing: 'در حال نوشتن…',
  nothingToWrite: 'در این روز چیز تازه‌ای نیست: ژورنال همهٔ آنچه متاتریدر نشان می‌دهد را دارد.',
  written: (count: number) => `${String(count)} کارت نوشته شد.`,
  writtenAndLinked: (writes: number, links: number) => `${String(writes)} کارت نوشته شد، ${String(links)} کارت وصل شد.`,

  fromPlan: 'از پلن خودش',
  twin: (hashtag: string, time: string): ReactNode =>
    sentence('یک ', ltr(hashtag), ' که ساعت ', ltr(time), ' نوشته‌اید شاید همین باشد — برای همین تیک نخورده.'),
  // §56, APPROVED by the owner 2026-10-13, as written.
  matchesPlan: (time: string): ReactNode => sentence('با پلنی که ساعت ', ltr(time), ' نوشتید یکی است: به همان وصل می‌شود و دوباره نوشته نمی‌شود.'),
  choice: {
    skip: 'فعلاً نه',
    write: 'یک کارت تازه بنویس',
    link: (hashtag: string, time: string): ReactNode => sentence('وصل به ', ltr(hashtag), ' ساعت ', ltr(time), ' خودتان'),
  },
  planTwin: (hashtag: string, time: string): ReactNode => sentence('از ', ltr(hashtag), ' ساعت ', ltr(time), ' خودتان گرفته شده'),
  /** §43 — APPROVED by the owner, 2026-10-11 (5L-B's dialog), around his words «لِگ» — «پله» since §69 (2026-10-18) — and «پیرامید»; «ساعت بروکر» is §40's. */
  add: (leg: string, time: string): ReactNode => sentence('پلهٔ ', ltr(leg), ' از پیرامیدی که ', ltr(time), ' به ساعت بروکر شروع شد'),
  fills: (columns: string): ReactNode => `وصل کردن فقط جاهای خالی آن را پر می‌کند: ${columns}.`,
  keeps: (columns: string): ReactNode => `آنچه خودتان نوشته‌اید می‌ماند: ${columns}.`,
  column: {
    mt5_ticket: 'تیکت',
    from_plan_card_id: 'پلنی که از آن آمده',
    commission_minor: 'کمیسیون',
    swap_minor: 'سواپ',
    mt5_broker_time: 'ساعت بروکر',
  },
  // PROPOSED (FARSI_COPY_REVIEW §44, 5L-B): the same sentence for a card he then deleted for good — nothing to restore.
  destroyed: (hashtag: string, when: string): ReactNode =>
    sentence(
      'این روی یک ', ltr(hashtag), ' بود که در ', ltr(when),
      ' پاکش کردید و بعد برای همیشه حذف شد — برای همین تیک نخورده. برای نوشتن دوباره تیکش بزنید.',
    ),
  deleted: (hashtag: string, when: string): ReactNode =>
    sentence(
      'این روی یک ', ltr(hashtag), ' بود که در ', ltr(when),
      ' پاکش کردید — برای همین تیک نخورده. برای نوشتن دوباره تیکش بزنید، یا کارت پاک‌شده را برگردانید.',
    ),

  synced: (count: number) => `از قبل در ژورنال: ${String(count)}.`,
  // FARSI_COPY_REVIEW §34, approved 2026-10-09; «سفارش معلق» wherever a pending order is meant by §56 question 3 (2026-10-13, D-540).
  ended: { CANCELED: 'لغو شد', EXPIRED: 'منقضی شد', REJECTED: 'رد شد' },
  endedOrder: (state: string, brokerTime: string): ReactNode =>
    sentence('این سفارش معلق در ساعت بروکر ', ltr(brokerTime), ' ', state, '، پس تیک نخورده. اگر تیکش بزنید، پلن از همان اول بسته نوشته می‌شود.'),
  closeAll: (count: number) => (count === 1 ? 'بستن پلنی که سفارش معلقش در متاتریدر تمام شد' : `بستن ${String(count)} پلنی که سفارش معلقشان در متاتریدر تمام شد`),
  closureLine: (hashtag: string, time: string, ticket: string, state: string, brokerTime: string): ReactNode =>
    sentence(ltr(hashtag), ' ', ltr(time), ' — سفارش معلق ', ltr(ticket), ' در ساعت بروکر ', ltr(brokerTime), ' ', state),
  closeOnly: (count: number) => `بستن ${String(count)} پلن`,
  closed: (count: number) => `${String(count)} پلن بسته شد.`,

  // §31 — approved 2026-10-08 (23B-1d); `tradeNotInJournal` re-worded by the owner for the unticked row, 2026-10-08 (23B-3).
  net: (amount: string): ReactNode => sentence('نتیجهٔ خالص ', ltr(amount)),
  fromTrade: 'مربوط به همین معامله',
  fromTypedTrade: (hashtag: string, time: string): ReactNode => sentence('از ', ltr(hashtag), ' ساعت ', ltr(time), ' خودتان'),
  noTrade: (hashtag: string): ReactNode =>
    sentence('معاملهٔ ورودش نه در ژورنال است نه در این خواندن، پس بدون ', ltr(hashtag), ' خودش نوشته می‌شود.'),
  tradeNotInJournal: (hashtag: string, day: string): ReactNode =>
    sentence(
      'معاملهٔ ورودش، در ', ltr(day), '، هنوز در هیچ ', ltr(hashtag), ' نیست، پس تیک نخورده. اگر تیکش بزنید بدون ', ltr(hashtag),
      ' نوشته می‌شود؛ بهتر است اول آن روز را همگام کنید.',
    ),
  notClosing: (ticket: string, hashtag: string): ReactNode =>
    sentence(ltr(ticket), ' یک معاملهٔ برگشتی (INOUT) است و ژورنال برایش ', ltr(hashtag), ' نمی‌نویسد.'),

  noEntry: (ticket: string): ReactNode =>
    sentence(ltr(ticket), ' قیمت ورود ندارد (قیمت سفارش معلق استاپ‌لیمیت خوانده نمی‌شود)، پس پلنی برایش نوشته نمی‌شود.'),
  orderUnreadable: (ticket: string, symbol: string): ReactNode =>
    sentence(ltr(ticket), ': ترمینال نماد ', ltr(symbol), ' را توصیف نمی‌کند، پس قیمت‌گذاری نمی‌شود.'),
  orderUnconvertible: (ticket: string, detail: string): ReactNode =>
    sentence(ltr(ticket), ' دقیق خوانده نشد: ', ltr(detail)),
  // §55, APPROVED by the owner 2026-10-13 — «پوزیشن» is the word (D-518): §29's own «دقیق خوانده نشد», for a deal — and what it holds back.
  dealUnconvertible: (ticket: string, detail: string): ReactNode =>
    sentence('معاملهٔ ', ltr(ticket), ' دقیق خوانده نشد، پس از پوزیشن آن چیزی پیشنهاد نمی‌شود: ', ltr(detail)),

  // §33, APPROVED by the owner 2026-10-08 (23B-3).
  missingTitle: 'همگام‌سازی آنچه جا مانده',
  beforeOpened: (hashtag: string, day: string): ReactNode =>
    sentence('معاملهٔ ورودش، در ', ltr(day), '، پیش از باز شدن این حساب در ژورنال است، پس بدون ', ltr(hashtag), ' خودش نوشته می‌شود.'),
  missingNothing: 'چیزی جا نمانده: ژورنال همهٔ معامله‌هایی را که متاتریدر از باز شدن این حساب نشان می‌دهد دارد.',

  // §35, PROPOSED (23B-4).
  openingSum: (sum: string, initial: string): ReactNode =>
    sentence('پیش از نخستین معامله، واریز و برداشت‌ها روی هم ', ltr(sum), ' می‌شوند، نه موجودی اولیهٔ ', ltr(initial), '، پس تیک نخورده. فقط اگر موجودی اولیه آن را از قبل ندارد تیکش بزنید.'),
  // §35: «اختلاف ساعت» approved (owner, 23B-5); re-checked for «جای‌گذاری» — it never had it.
  clockAssumed: 'ساعت بروکر برای این تاریخ سنجیده نشده، پس زمانش با اختلاف ساعتِ تاریخ دیگری حساب شده — بررسی‌اش کنید.',

  // §37, approved 2026-10-10 (23C-2).
  stopAll: (count: number) => `نوشتن حد ضررهایی که متاتریدر دید روی ${String(count)} معاملهٔ موجود در ژورنال — فقط خانه‌های خالی`,
  stopsOnly: (count: number) => `نوشتن حد ضرر ${String(count)} معامله`,
  stopped: (count: number) => `حد ضرر ${String(count)} معامله نوشته شد.`,
  stopKept: (typed: string): ReactNode => sentence('مقدار خودتان نگه داشته شد: ', ltr(typed), '.'),
  stopDropped: 'نخستین حد ضررش در سمت سودِ ورود بود، پس به‌عنوان حد ضرر نوشته نمی‌شود.',

  // §38, approved 2026-10-10 (D-380).
  clockFrom: (day: string, offset: string): ReactNode =>
    sentence('بازار بسته است، پس ساعت بروکر الان سنجیده نشد. همهٔ ردیف‌ها با اختلاف ساعتی که ', ltr(day), ' سنجیده شد (', ltr(offset), ') جای‌گذاری شده‌اند و «ساعت فرضی» خورده‌اند — زمان‌ها را بررسی کنید.'),
  clockAssumedFrom: (day: string): ReactNode => sentence('ساعت فرضی: با اختلاف ساعتِ سنجیده‌شده در ', ltr(day), ' — زمانش را بررسی کنید.'),

  // §47 — APPROVED by the owner, 2026-10-11 (SYNC-1's dialog): the shorter of two.
  clockRefused: 'ساعت بروکر از روی قیمتِ در حال حرکت خوانده می‌شود و بازار بسته است، پس چیزی همگام نمی‌شود. با باز شدن بازار حل می‌شود — آن‌وقت دوباره بخوانید.',
  // §47 — his ruling, 2026-10-11 (session 6's brief): «درست خوانده نشد», not «قابل‌اعتماد خوانده نشد».
  clockUnreliable: (detail: string): ReactNode => sentence('ساعت بروکر درست خوانده نشد (', ltr(detail), ')، پس چیزی همگام نمی‌شود. دوباره بخوانید.'),

  // §47: the question's second sentence and `done` with its login are his (2026-10-11); «فعلاً نه» is §30's; `confirm` and `failed` PROPOSED.
  bind: {
    question: (accountName: string, company: string, terminalNumber: string): ReactNode =>
      sentence(
        '«', accountName, '» به حساب ', ltr(terminalNumber), ' در ', ltr(company),
        ' وصل شود؟ از آن پس معامله‌های همین حساب متاتریدر در این حساب ژورنال همگام و ثبت می‌شوند.',
      ),
    confirm: 'وصل کردن این حساب',
    cancel: 'فعلاً نه',
    failed: 'این حساب وصل نشد، پس چیزی همگام نمی‌شود.',
    done: (terminalNumber: string): ReactNode => sentence('به حساب ', ltr(terminalNumber), ' وصل شد.'),
  },
  // PROPOSED (§47).
  accountMismatch: (journalNumber: string, terminalNumber: string): ReactNode =>
    sentence(
      'این حساب ژورنال، حساب ', ltr(journalNumber), ' است. ترمینال با حساب ', ltr(terminalNumber),
      ' وارد شده است، پس هیچ‌چیز از آن در این حساب همگام نمی‌شود. اگر بروکرتان را عوض کرده‌اید، حساب را باز کنید و شمارهٔ حساب متاتریدرش را تغییر دهید.',
    ),

  // §47: the fill panel's four, reworded to the sync — «همگام نمی‌شود» kept by his ruling of 2026-10-11; «نماد» is D-267's.
  unknownSymbol: (symbol: string): ReactNode =>
    // §52 — reworded to «مشخصات» by his ruling of 2026-10-12, still PROPOSED as a sentence: a definition is the account's own; §47's approved sentence said «در این ژورنال نمادی نیست».
    sentence('این حساب مشخصات ', ltr(symbol), ' را ثبت نکرده، پس قیمت‌هایش خوانده نمی‌شود و همگام نمی‌شود.'),
  scaleMismatch: (symbol: string, terminalScale: string, journalScale: string): ReactNode =>
    sentence(
      'ترمینال قیمت ', ltr(symbol), ' را با مقیاس ', ltr(terminalScale), ' می‌دهد و مشخصاتِ این حساب از ', ltr(journalScale),
      ' استفاده می‌کند. همگام‌کردنش همهٔ قیمت‌ها را به همان اندازه غلط می‌کند، پس همگام نمی‌شود.',
    ),
  feeCharged: (fee: string): ReactNode =>
    sentence('بروکر روی این معامله کارمزدی گرفته (', ltr(fee), ') و این ژورنال جایی برای ثبتش ندارد، پس همگام نمی‌شود. این معامله را دستی ثبت کنید.'),
  alreadyRecorded: (ticket: string): ReactNode =>
    sentence(ltr(ticket), ' همین حالا روی یک #trade در این حساب هست، پس دوباره ثبت نمی‌شود.'),
  changed: 'متاتریدر یا ژورنال از این پیش‌نمایش به بعد تغییر کرده است. این نسخهٔ تازه است — بررسی کنید و دوباره تأیید کنید.',
}

export default fa
