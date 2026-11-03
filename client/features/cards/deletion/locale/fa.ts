import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner on 2026-09-17 (`FARSI_COPY_REVIEW.md` §17, D-218) — the review's vocabulary (بازگردانی, as the backup
 * rows say it) and R1's tone. A hashtag, a clock time and a count are isolated, so the sentence runs right to left.
 */
const fa = {
  /**
   * The countdown's words (day 17 §2) are **proposed, not yet approved** — `FARSI_COPY_REVIEW.md` §21 carries them
   * for the owner's ruling, as the rule requires for any string written after his review. The vocabulary is §17's
   * and §19's: `بازگردانی`, `حذف برای همیشه`, `کارت‌های حذف‌شده`.
   */
  strip: {
    oneDeleted: (hashtag: string, time: string, seconds: number): ReactNode =>
      sentence(ltr(hashtag), ' ساعت ', ltr(time), ' حذف شد — تا ', ltr(String(seconds)), ' ثانیهٔ دیگر برای همیشه حذف می‌شود.'),
    manyDeleted: (count: number, seconds: number): ReactNode =>
      sentence(ltr(String(count)), ' کارت حذف شد — تا ', ltr(String(seconds)), ' ثانیهٔ دیگر برای همیشه حذف می‌شوند.'),
    undo: 'بازگردانی',
    dismiss: 'بستن',
    notDeleted: 'یکی از کارت‌ها برای همیشه حذف نشد؛ هنوز در کارت‌های حذف‌شدهٔ همان روز هست.',
    notRestored: 'یکی از کارت‌ها برنگشت؛ هنوز در کارت‌های حذف‌شدهٔ همان روز هست.',
    restoring: 'در حال بازگردانی…',
    error: 'کارت بازگردانی نشد.',
  },
  day: {
    count: (count: number): ReactNode => sentence(ltr(String(count)), ' کارت حذف‌شده'),
    list: 'کارت‌های حذف‌شدهٔ این روز',
    marker: 'حذف‌شده',
    restore: 'بازگردانی',
    // Proposed for the owner's ruling — `FARSI_COPY_REVIEW.md` §21 (day 17 §3).
    selectedCount: (count: number): ReactNode => sentence(ltr(String(count)), ' انتخاب‌شده'),
    deleteSelected: 'حذف انتخاب‌شده‌ها برای همیشه…',
  },
  // `FARSI_COPY_REVIEW.md` §19, approved by the owner on 2026-09-17 (14g, D-224).
  /** "Delete all" for the day (UX-1 item 2) — §36, **PROPOSED**. */
  wholeDay: {
    open: 'حذف همه',
    openLabel: (count: number): string => `حذف همهٔ ${String(count)} کارت این روز…`,
    title: (day: string): ReactNode => sentence('همهٔ کارت‌های ', ltr(day), ' حذف شود؟'),
    body: (cards: number, images: number): ReactNode =>
      images === 0
        ? sentence(ltr(String(cards)), ' کارت حذف می‌شود. تصویری ندارند.')
        : sentence(ltr(String(cards)), ' کارت و ', ltr(String(images)), ' تصویر حذف می‌شود.'),
    scope: 'هیچ کارتی از روزهای دیگر یا حساب‌های دیگر حذف نمی‌شود.',
    linked: (count: number): ReactNode =>
      sentence(
        ltr(String(count)), ' کارت در روزهای دیگر به این‌ها وصل است — معامله‌ای که از یک پلن ثبت شده، یا نتیجهٔ یک معامله. ',
        'می‌مانند، ولی وقتی این‌ها برای همیشه حذف شوند آن پیوند را از دست می‌دهند.',
      ),
    changed: 'روز از وقتی این پنجره باز شد تغییر کرد، پس چیزی حذف نشد. عددهای بالا وضع کنونی روز است.',
    moments: (count: number): ReactNode =>
      sentence(ltr(String(count)), ' کارت ', ltr('#live'), ' از این معامله‌ها که در روزهای دیگر ثبت شده، همراهشان برای همیشه حذف می‌شود.'),
    window: (seconds: number): ReactNode =>
      sentence('تا ', ltr(String(seconds)), ' ثانیه می‌توانید بازگردانی کنید؛ بعد از آن با تصویرهایشان برای همیشه حذف می‌شوند.'),
    confirm: (count: number): string => `حذف ${String(count)} کارت`,
    error: 'کارت‌ها حذف نشدند.',
  },
  permanent: {
    open: 'حذف برای همیشه…',
    title: (label: string): string => `این ${label} برای همیشه حذف شود؟`,
    images: (count: number): ReactNode =>
      count === 0
        ? 'این کار کارت را از ژورنال حذف می‌کند؛ تصویری ندارد.'
        : sentence('این کار کارت و ', ltr(String(count)), ' تصویرش را از ژورنال حذف می‌کند، همراه با فایل‌های تصویر روی دیسک.'),
    linked: (count: number, hashtag: string, from: string): ReactNode =>
      sentence(
        ltr(String(count)), ' ', ltr(hashtag), ' از این ', ltr(from),
        count === 1 ? ' ثبت شده است. پیوندش' : ' ثبت شده‌اند. پیوندشان',
        ' با آن از بین می‌رود و دیگر برنمی‌گردد.',
      ),
    // §56, his answer to question 6 (2026-10-13): a sentence of its own for plans drawn from an analysis — «ساخته», not «ثبت».
    drawn: (count: number, hashtag: string, from: string): ReactNode =>
      sentence(
        ltr(String(count)), ' ', ltr(hashtag), ' از این ', ltr(from),
        count === 1 ? ' ساخته شده است. پیوندش' : ' ساخته شده‌اند. پیوندشان',
        ' با آن از بین می‌رود و دیگر برنمی‌گردد.',
      ),
    linkedDeleted: (count: number, hashtag: string): ReactNode =>
      sentence(ltr(String(count)), ' ', ltr(hashtag), ' حذف‌شده هم به آن پیوند دارد و اگر بازگردانی شود، بدون این پیوند برمی‌گردد.'),
    // §31, re-ruled by the owner 2026-10-08 (23B-2), word for word — and the singular approved as written, 23B-3:
    // «این #trade، 1 کارت نتیجه دارد. کارت می‌ماند؛ فقط پیوندش با این معامله از بین می‌رود و برنمی‌گردد.»
    settledBy: (count: number, _hashtag: string, from: string): ReactNode =>
      sentence(
        'این ', ltr(from), '، ', ltr(String(count)), ' کارت نتیجه دارد. ',
        count === 1 ? 'کارت می‌ماند؛ فقط پیوندش' : 'کارت‌ها می‌مانند؛ فقط پیوندشان',
        ' با این معامله از بین می‌رود و برنمی‌گردد.',
      ),
    settledByDeleted: (count: number): ReactNode =>
      sentence(ltr(String(count)), ' کارت نتیجهٔ حذف‌شده هم مال همین معامله است؛ اگر بازگردانی شود، بدون این پیوند برمی‌گردد.'),
    balance: 'موجودی تغییر نمی‌کند: از وقتی این کارت را حذف کردید، دیگر در آن حساب نمی‌شود.',
    reminders: (count: number): string => (count === 1 ? 'یادآورش هم حذف می‌شود.' : `${String(count)} یادآورش هم حذف می‌شوند.`),
    moments: (count: number): ReactNode => sentence(ltr(String(count)), ' کارت ', ltr('#live'), 'ش هم حذف می‌شود.'),
    // Proposed for the owner's ruling — `FARSI_COPY_REVIEW.md` §21 (day 17 §3).
    manyTitle: (count: number): string => `${count} کارت برای همیشه حذف شوند؟`,
    manyImages: (cards: number, images: number): ReactNode =>
      images === 0
        ? sentence('این کار ', ltr(String(cards)), ' کارت را از ژورنال حذف می‌کند؛ تصویری ندارند.')
        : sentence('این کار ', ltr(String(cards)), ' کارت و ', ltr(String(images)), ' تصویرشان را از ژورنال حذف می‌کند، همراه با فایل‌های تصویر روی دیسک.'),
    manyLinked: (count: number): ReactNode =>
      sentence(ltr(String(count)), ' کارت که از این‌ها ثبت شده‌اند پیوندشان را از دست می‌دهند و دیگر برنمی‌گردد.'),
    // §31, APPROVED 2026-10-08 (23B-2), as proposed.
    manySettled: (count: number): ReactNode =>
      sentence(ltr(String(count)), ' کارت نتیجهٔ این معامله‌ها می‌مانند؛ فقط پیوندشان از بین می‌رود و دیگر برنمی‌گردد.'),
    manyBackupsHold: (holding: number, kept: number, takenAt: ReactNode): ReactNode =>
      sentence('کارت‌ها همین حالا از ژورنال حذف می‌شوند. دست‌کم ', ltr(String(holding)), ' از ', ltr(String(kept)), ' پشتیبانِ نگهداری‌شده هنوز آن‌ها را همراه با تصویرهایشان دارند — قدیمی‌ترینشان از ', takenAt, ' — تا وقتی پشتیبان‌های تازه‌تر جایشان را بگیرند.'),
    manyBackupsNone: 'هیچ پشتیبانی آن‌ها را ندارد. پس از حذف، دیگر راهی برای برگرداندنشان نیست.',
    /** The day and the clock isolated one at a time, as `backup.takenAt` does, so `ساعت` keeps its place. */
    takenAt: (day: string, clock: string): ReactNode => sentence(ltr(day), ' ساعت ', ltr(clock)),
    backupsHold: (holding: number, kept: number, oldest: ReactNode): ReactNode =>
      sentence(
        'کارت همین حالا از ژورنال حذف می‌شود. ', ltr(String(holding)), ' از ', ltr(String(kept)),
        ' پشتیبانِ نگهداری‌شده هنوز آن را همراه با تصویرهایش دارند — قدیمی‌ترینشان از ', oldest,
        ' — تا وقتی پشتیبان‌های تازه‌تر جایشان را بگیرند.',
      ),
    backupsNone: 'هیچ پشتیبانی آن را ندارد. پس از حذف، دیگر راهی برای برگرداندنش نیست.',
    confirm: 'حذف برای همیشه',
    error: 'کارت برای همیشه حذف نشد.',
  },
} satisfies Words<typeof en>

export default fa
