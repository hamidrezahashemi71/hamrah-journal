import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §54 (SET-1) — «تنظیمات» is the owner's own word, from the session's brief, and its four
 * questions were **RULED by him, 2026-10-12**: «نام‌های AI», «کنار گذاشتن» / «کنارگذاشته», «ورژن» for a version and for
 * its label, «پیش‌فرض برنامه». The rows he was not asked about follow those words and are still PROPOSED. Reused from approved sections: «ستاپ» (§43), «چک‌لیست ورود» (§48), «کارت», «حذف»,
 * «پله» (§43, «لِگ» until §69), «برنامهٔ خروج» (§43's «این ستاپ برنامهٔ خروج خودش را دارد»). `#analysis`, `#note`, `R:R` and every count
 * stay Latin and isolated; a setup's or a source's own name runs in its own direction.
 */
const fa: Words<typeof en> = {
  title: 'تنظیمات',

  setups: {
    // §124 Q1, APPROVED 2026-11-20: «پلی» everywhere.
    title: 'پلی‌ها',
    intro: 'هر پلی یک ورژن از روش ورود شماست: چک‌لیست ورودش، و اینکه برنامهٔ خروج خودش را دارد یا نه. ورژنی که کارتی آن را نام برده هرگز عوض نمی‌شود — تغییرِ آن به‌صورت ورژن تازه ذخیره می‌شود.',
    loadError: 'پلی‌ها خوانده نشد.',
    add: 'پلی تازه',
    edit: 'ویرایش',
    retire: 'کنار گذاشتن',
    builtIn: 'پیش‌فرض برنامه',
    retired: 'کنارگذاشته',
    ownExit: 'برنامهٔ خروج خودش',
    items: (count: string): ReactNode => sentence(ltr(count), ' مورد در چک‌لیست'),
    noItems: 'بدون چک‌لیست',
  },

  form: {
    newTitle: 'پلی تازه',
    editTitle: (name: ReactNode): ReactNode => sentence('ویرایش ', name),
    name: 'نام',
    nameError: '1 تا 24 نویسه.',
    version: 'ورژن',
    versionHint: 'مثلاً 1.0',
    versionError: '1 تا 12 نویسه.',
    description: 'توضیح',
    descriptionHint: 'اختیاری.',
    descriptionError: 'حداکثر 280 نویسه.',
    rrMin: 'حداقل R:R این نسخه',
    rrMinHint: 'اختیاری، مثلاً 1.00. به‌جای حداقل حساب کنار R:R محاسبه‌شده نشان داده می‌شود؛ هیچ‌وقت جلوی چیزی را نمی‌گیرد.',
    rrMinError: 'R:R بزرگ‌تر از 0 وارد کنید، مثلاً 1.00 — یا خالی بگذارید تا حداقل حساب به کار رود.',
    ownExit: 'برنامهٔ خروج خودش را دارد',
    ownExitHint: 'در این صورت پلهٔ اولی که زیر حداقل R:R حساب باشد فقط به‌عنوان اطلاع نشان داده می‌شود، نه هشدار.',
    dayContext: 'روز این پلی',
    dayContextChip: { TREND: 'روز روند', RANGE: 'روز رنج' },
    dayContextHint: 'پلنی که از سطح پرپ ساخته شود، در روزی با همین ساختار روز با این پلی باز می‌شود. اختیاری.',
    dayContextHeld: (name: string, day: string): string => `«${day}» را ${name} دارد — هر روز یک پلی. یکی را بردارید.`,
    checklist: 'چک‌لیست ورود',
    checklistHint: 'هر خط یک مورد؛ طوری بنویسید که هم برای خرید خوانده شود هم برای فروش. روی معامله به هر کدام بله یا نه جواب می‌دهید.',
    checklistError: 'هر خط حداکثر 120 نویسه است.',
    item: (place: string): string => `مورد ${place}`,
    addItem: 'افزودن خط',
    moveUp: 'بالا بردن',
    moveDown: 'پایین بردن',
    remove: 'برداشتن',
    save: 'ذخیره',
    saveNewVersion: 'ذخیره به‌صورت ورژن تازه',
    saving: 'در حال ذخیره…',
    saveError: 'پلی ذخیره نشد.',
    newVersion: (title: ReactNode, cards: string): ReactNode =>
      sentence(ltr(cards), ' کارت ', title, ' را نام برده‌اند، پس همان‌طور که هست می‌ماند. تغییر شما به‌صورت ورژن تازه ذخیره می‌شود: برای آن ورژنِ خودش را بنویسید.'),
    newVersionMoved: (title: ReactNode): ReactNode =>
      sentence('یک تغییر گروهی پلی، کارت‌ها را از ', title, ' برده است، پس همان‌طور که هست می‌ماند. تغییر شما به‌صورت ورژن تازه ذخیره می‌شود: برای آن ورژنِ خودش را بنویسید.'),
    needsNewLabel: 'برای ورژن تازه، ورژنِ جدا بنویسید و نام را نگه دارید.',
    renamesInUse: 'کارتی این ورژن را نام برده، پس نام و ورژنش عوض نمی‌شود. توضیحش را می‌توان عوض کرد.',
    renamesMoved: 'یک تغییر گروهی پلی، کارت‌ها را از این ورژن برده است، پس نام و ورژنش عوض نمی‌شود. توضیحش را می‌توان عوض کرد.',
  },

  retire: {
    title: (name: ReactNode): ReactNode => sentence(name, ' کنار گذاشته شود؟'),
    body: (cards: string): ReactNode =>
      sentence('از فهرست پلی‌ها بیرون می‌رود و روی ', ltr(cards), ' کارتی که آن را نام برده‌اند می‌ماند. ورژنِ کنارگذاشته برنمی‌گردد: برای معامله با آن، ورژن تازه ذخیره کنید.'),
    confirm: 'کنار گذاشتن',
    retiring: 'در حال کنار گذاشتن…',
    error: 'پلی کنار گذاشته نشد.',
  },

  sources: {
    title: 'نام‌های AI',
    intro: (): ReactNode => sentence('AIهایی که یک تحلیل یا یادداشت می‌تواند به‌عنوان نویسنده نام ببرد. تغییر نام هر کدام، آن را روی همهٔ کارت‌هایی که نامش را برده‌اند عوض می‌کند.'),
    loadError: 'نام‌های AI خوانده نشد.',
    none: 'هنوز نامی نیست. همین پایین، یا از فرم یک کارت، یکی اضافه کنید.',
    newName: 'نام AI تازه',
    add: 'افزودن',
    rename: 'تغییر نام',
    save: 'ذخیره',
    hide: 'پنهان کردن',
    show: 'نمایش',
    hidden: 'پنهان',
    delete: 'حذف',
    inUse: (cards: string): ReactNode => sentence('روی ', ltr(cards), ' کارت نام برده شده: می‌توان پنهانش کرد، نه حذف.'),
    error: 'تغییر ذخیره نشد.',
    deleteTitle: (name: ReactNode): ReactNode => sentence(name, ' حذف شود؟'),
    deleteBody: 'هیچ کارتی آن را نام نبرده، پس چیز دیگری عوض نمی‌شود.',
    deleteConfirm: 'حذف نام',
  },
  // §95 — APPROVED 2026-10-29 (UX-6B). نام هفت دسته واژه‌های خود اوست.
  categories: {
    label: 'دسته‌های تنظیمات',
    account: 'حساب',
    connections: 'اتصال‌ها',
    chat: 'گفت‌وگو',
    alerts: 'هشدارها',
    journal: 'ژورنال',
    backup: 'پشتیبان',
    modules: 'افزونه‌ها',
    sim: 'شبیه‌ساز',
  },
  search: {
    label: 'جستجو در تنظیمات',
    empty: 'تنظیمی با این نام نیست.',
  },
  archivedFacts: 'جزئیات حساب بایگانی‌شده این‌جا ویرایش نمی‌شود؛ اول آن را برگردانید.',
  unknownAccount: 'هیچ‌یک از حساب‌های شما این نشانی را ندارد.',
  save: {
    save: 'ذخیره',
    saving: 'در حال ذخیره…',
    saved: 'ذخیره شد.',
    failed: (block: string, reason: string): string => `${block}: ذخیره نشد — ${reason}`,
    refused: (block: string): string => `${block}: ذخیره نشد — خانه‌های علامت‌خورده را درست کنید.`,
    savedBefore: (blocks: string): string => `(پیش از آن ذخیره شد: ${blocks}.)`,
  },
  leave: {
    title: 'ذخیره نشده — بروم؟',
    stay: 'بمانم',
    leave: 'بروم',
  },
}

export default fa
