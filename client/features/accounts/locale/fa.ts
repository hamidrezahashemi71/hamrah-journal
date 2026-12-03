import { createElement, type ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §9 and §10 (D-162), the daily limit in §14, plus R10 — an account with cards and no
 * images, ruled in 12b-3's planning. The account type and the opening date are Latin inside a Farsi line, so
 * each is isolated; the broker arrives with its own `dir="auto"`.
 */
const strong = (text: string): ReactNode => createElement('strong', null, text)

const fa = {
  title: 'حساب‌ها',
  new: 'حساب جدید',
  empty: {
    title: 'با یک حساب شروع کنید',
    body: 'هر حساب معاملاتی روزهایی را که برایش ثبت می‌کنید در خود دارد. بعداً می‌توانید حساب‌های دیگری هم اضافه کنید.',
    create: 'ساختن حساب',
  },
  editTitle: (name: ReactNode): ReactNode => sentence('ویرایش ', name),
  row: {
    meta: (type: string, broker: ReactNode, openedOn: string): ReactNode =>
      sentence(ltr(type), ' · ', broker, ' · افتتاح ', ltr(openedOn)),
    starting: 'اولیه',
    edit: 'ویرایش',
    delete: 'حذف',
    /** UX-1 — §36، پیشنهادی. */
    archive: 'بایگانی',
    archiveError: 'حساب بایگانی نشد.',
  },
  /** UX-3 — §46؛ عنوان، متن و دکمه به انتخاب خودش در گفت‌وگوی همان جلسه. */
  archive: {
    title: (name: ReactNode): ReactNode => sentence(name, ' بایگانی شود؟'),
    body: 'با همهٔ کارت‌ها و تصویرهایش به «حساب‌های بایگانی‌شده» می‌رود. هر وقت بخواهید برمی‌گردد.',
    button: 'بایگانی کن',
  },
  archived: {
    title: 'حساب‌های بایگانی‌شده',
    empty: 'حساب بایگانی‌شده‌ای نیست. از صفحهٔ حساب‌ها یکی را بایگانی کنید تا بی آن‌که چیزی حذف شود از جلوی چشم برود.',
    on: (day: string): ReactNode => sentence('بایگانی ', ltr(day)),
    open: 'باز کردن',
    restore: 'بازگرداندن به حساب‌ها',
    restoreError: 'حساب به فهرست برنگشت.',
    note: 'حساب بایگانی‌شده کارت‌ها، تصویرها و پشتیبان‌هایش را نگه می‌دارد؛ فقط از فهرست و انتخاب حساب کنار می‌رود.',
  },
  form: {
    name: 'نام',
    type: 'نوع',
    broker: 'بروکر',
    currency: 'ارز',
    openedOn: 'تاریخ افتتاح',
    startingBalance: 'موجودی اولیه',
    balanceHint: 'دو رقم اعشار، مثلاً 10000.00',
    balanceError: 'مبلغی مثل 10000.00 وارد کنید — حداکثر دو رقم اعشار.',
    /** PROPOSED, `FARSI_COPY_REVIEW.md` §22 — not approved. */
    mt5Account: 'حساب متاتریدر',
    mt5AccountHint: 'اختیاری. شماره‌ای که این حساب با آن معامله می‌کند — اگر خالی باشد، هنگام همگام‌سازی یک‌بار پرسیده می‌شود.',
    mt5AccountError: 'شمارهٔ حساب را با رقم وارد کنید، مثلاً 53080421، یا خالی بگذارید.',
    maxRisk: 'حداکثر ریسک هر معامله (%)',
    maxRiskHint: 'پلنی که بالاتر از این باشد هشدار می‌گیرد. خالی یعنی بدون هشدار.',
    maxRiskError: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 1.00 — یا برای بدون هشدار خالی بگذارید.',
    minRr: 'حداقل R:R',
    minRrHint: 'پلنی که پایین‌تر از این باشد هشدار می‌گیرد. خالی یعنی بدون هشدار.',
    minRrError: 'R:R بیشتر از صفر وارد کنید، مثلاً 2.00 — یا برای بدون هشدار خالی بگذارید.',
    dailyLoss: 'حداکثر ضرر روزانه (%)',
    dailyLossHint: 'از موجودی ابتدای روز. ضرر امروز با این مقایسه می‌شود. خالی یعنی بدون هشدار.',
    dailyLossError: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 3.00 — یا برای بدون هشدار خالی بگذارید.',
    create: 'ساختن حساب',
    saveChanges: 'ذخیرهٔ تغییرات',
    saving: 'در حال ذخیره…',
    saveError: 'حساب ذخیره نشد.',
  },
  delete: {
    title: (name: ReactNode): ReactNode => sentence(name, ' حذف شود؟'),
    button: 'حذف حساب',
    body: (cards: number, images: number): ReactNode => {
      if (cards === 0 && images === 0) return 'این حساب کارت یا تصویری ندارد؛ فقط خود حساب حذف می‌شود.'
      if (images === 0) return sentence('این کار ', strong(`${String(cards)} کارت`), ' را حذف می‌کند؛ تصویری ندارد.')
      return sentence(
        'این کار ',
        strong(`${String(cards)} کارت`),
        ' و ',
        strong(`${String(images)} تصویر`),
        ' را، همراه با فایل تصویرها روی دیسک، حذف می‌کند.',
      )
    },
    // PROPOSED (FARSI_COPY_REVIEW §59).
    reviews: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} مرور روز`), ' را هم حذف می‌کند.'),
    // APPROVED (FARSI_COPY_REVIEW §61, 2026-10-14).
    priceAlerts: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} هشدار قیمت`), ' را هم حذف می‌کند.'),
    // APPROVED (FARSI_COPY_REVIEW §63 Q4, 2026-10-14): counted in days.
    contexts: (count: number): ReactNode => sentence(strong(`${String(count)} روز`), ' ساختار دارند؛ این کار آن‌ها را هم حذف می‌کند.'),
    reminders: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} یادآور`), ' را هم حذف می‌کند.'),
    // PROPOSED (FARSI_COPY_REVIEW §71).
    tags: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} برچسب`), ' را هم حذف می‌کند.'),
    // APPROVED 2026-11-23 — FARSI_COPY_REVIEW §147 (TAG-2).
    taggedLessons: (count: number): ReactNode => sentence('برچسب‌هایش از ', strong(`${String(count)} درسِ`), ' کتابخانه هم برداشته می‌شود؛ خود درس‌ها می‌مانند.'),
    // APPROVED (FARSI_COPY_REVIEW §72 Q4, 2026-10-18): «تغییر».
    revisions: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} تغییر`), ' ثبت‌شده در تاریخچهٔ کارت‌ها را هم حذف می‌کند.'),
    // PROPOSED (FARSI_COPY_REVIEW §73).
    moods: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} ثبت حال و هوا`), ' را هم حذف می‌کند.'),
    dayEnds: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} «پایان روز»`), ' را هم حذف می‌کند.'), // PROPOSED
    // APPROVED 2026-12-02 — FARSI_COPY_REVIEW §156 row 1 (PAUSE-1).
    pauses: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} «مکث»`), ' ثبت‌شده را هم حذف می‌کند.'),
    // APPROVED 2026-12-03 — FARSI_COPY_REVIEW §157 row 36 (CHART-1).
    chartLevels: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} سطح چارت`), ' را هم حذف می‌کند.'),
    // APPROVED with the EXEC-1 plan, 2026-10-23 (FARSI_COPY_REVIEW §82).
    executorOrders: (count: number): ReactNode => sentence('این کار سابقهٔ ', strong(`${String(count)} سفارشِ فرستاده از پلن`), ' را هم حذف می‌کند.'),
    // APPROVED — FARSI_COPY_REVIEW §152 (EXEC-SENT-1).
    settlements: (count: number): ReactNode => sentence('و ', strong(`${String(count)} تصمیم`), ' دربارهٔ سفارش‌هایی که متاتریدر جواب روشنی برایشان نداد — گذاشته شد یا نه.'),
    liveOrders: (count: number): ReactNode => sentence(strong(`${String(count)} سفارش معلق`), ' فرستاده از پلن شاید هنوز در متاتریدر منتظر باشد. تا وقتی هست حساب حذف نمی‌شود — اول روی پلنش «لغو سفارش» را بزنید.'),
    // PROPOSED — FARSI_COPY_REVIEW §90 (WAIT-1).
    waitTasks: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} کار فهرست انتظارِ`), ' خود حساب را هم حذف می‌کند.'),
    // PROPOSED, for the owner's ruling (FARSI_COPY_REVIEW §91).
    aiDays: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} روز گفت‌وگو با Claude`), ' را هم حذف می‌کند.'),
    // APPROVED 2026-11-03 — FARSI_COPY_REVIEW §111 (MENTOR-1A).
    lessons: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} درسِ`), ' خود حساب را هم حذف می‌کند.'),
    // PROPOSED, for the owner's ruling (FARSI_COPY_REVIEW §116, SMB7-C).
    routines: (count: number): ReactNode => sentence('این کار ', strong(`${String(count)} روز «آیین پیش‌بازار»`), ' را هم حذف می‌کند.'),
    error: 'حساب حذف نشد.',
  },
} satisfies Words<typeof en>

export default fa
