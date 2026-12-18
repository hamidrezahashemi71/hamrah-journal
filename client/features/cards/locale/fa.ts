import { createElement, type ReactNode } from 'react'

import { parseMoneyToMinor } from '../../../../shared/money.ts'
import { decimalProblem } from '../../../../shared/price.ts'
import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §2, §3, §5 and §9 (D-162). A figure inside a Farsi sentence —
 * a clock time, a count — is isolated, so the sentence runs right to left around it.
 */

/**
 * A money box that will not read, said in Farsi from the fact (D-164's shape). **Whether it reads is the money
 * parser's question**, exactly as in English; `decimalProblem` only chooses the words, over the digits with the
 * sign and a comma separator normalised, because the money parser accepts both and the price reader does not.
 */
function moneyRefusal(text: string): string | null {
  if (text.trim() === '') return null
  try {
    parseMoneyToMinor(text)
    return null
  } catch {
    const found = decimalProblem(text.trim().replace(/^-/, '').replace(',', '.'), 100)
    if (found?.problem === 'tooPrecise') return `مبلغ حداکثر دو رقم اعشار دارد: ${text}`
    if (found?.problem === 'tooLarge') return `این عدد برای ثبت دقیق بیش از حد بزرگ است: ${text}`
    return `این مبلغ معتبر نیست: ${text}`
  }
}

const fa = {
  actions: {
    edit: 'ویرایش',
    delete: 'حذف',
  },
  picker: {
    new: 'جدید',
    shortcut: (kind: string, digit: string): string => `${kind}، میانبر ${digit}`,
  },
  kinds: {
    newTitle: (label: string): string => `${label} جدید`,
    editTitle: (label: string): string => `ویرایش ${label}`,
    recordTitle: (label: string): string => `ثبت ${label}`,
    add: (label: string): string => `افزودن ${label}`,
    fast: (label: string): string => `${label} سریع`, // §179 — «پلن سریع» is his (the brief, 2026-12-17)
    record: (label: string): string => `ثبت ${label}`,
    deleteTitle: (label: string): string => `این ${label} حذف شود؟`,
  },
  form: {
    saving: 'در حال ذخیره…',
    saveChanges: 'ذخیرهٔ تغییرات',
    saveError: 'کارت ذخیره نشد.',
  },
  fields: {
    entry: 'متن',
    note: 'یادداشت',
    timeframe: 'تایم‌فریم',
    moneyHint: 'حداکثر دو رقم اعشار، مثلاً 125.50',
  },
  result: {
    profit: 'سود',
    loss: 'ضرر',
    /** 14f (D-223) — `FARSI_COPY_REVIEW.md` §18, approved by the owner. */
    netHint: 'رقم خالص — در متاتریدر، Profit + Commission + Fee + Swap از همان ردیف History.',
  },
  refuse: {
    money: (text: string): string | null => moneyRefusal(text),
  },
  when: {
    day: 'روز',
    dayHint: 'زیر کدام روز ثبت شود.',
    happenedOn: 'زمان وقوع',
    happenedOnHint: 'زمانی که واقعاً اتفاق افتاد. ترتیب کارت‌ها و تغییر موجودی بر همین اساس است.',
    time: 'ساعت',
    timeHint: '24 ساعته، مثلاً 14:30',
    timePlaceholder: 'HH:MM',
    timeRefusal: (time: string): string => `ساعت را به شکل HH:MM وارد کنید — «${time}» وارد شده.`,
    now: 'اکنون',
    change: 'تغییر روز و ساعت',
  },
  fold: {
    fold: 'جمع کردن کارت',
    unfold: 'باز کردن کارت',
    foldAll: 'جمع کردن همه',
    unfoldAll: 'باز کردن همه',
    compact: 'فشرده', // FARSI_COPY_REVIEW §141 Q1 — APPROVED 2026-11-22, his own word
    density: 'نمای کارت‌ها', // §141 Q2 — APPROVED 2026-11-22
  },
  order: {
    newest: 'جدیدترین بالا',
    oldest: 'قدیمی‌ترین بالا',
    toOldest: 'با یک کلیک: به ترتیب زمان، قدیمی‌ترین بالا. کارت متصل زیر کارت مادرش می‌ماند.',
    toNewest: 'با یک کلیک: جدیدترین بالا. کارت متصل زیر کارت مادرش می‌ماند.',
  },
  draft: {
    offered: (at: string): ReactNode =>
      sentence(
        'یک پیش‌نویس ذخیره‌نشده از ساعت ',
        ltr(at),
        ' دارید که پیش از تغییر این کارت در جای دیگر نوشته شده. کارت ذخیره‌شده نمایش داده می‌شود.',
      ),
    useMine: 'استفاده از پیش‌نویس',
    discard: 'حذف پیش‌نویس',
    restored: (at: string): ReactNode => sentence('آنچه ساعت ', ltr(at), ' ذخیره نشده بود برگردانده شد.'),
    dismiss: 'بستن',
    lostImages: (count: number): string | null => {
      if (count <= 0) return null
      if (count === 1) return 'یک اسکرین‌شات همراه این پیش‌نویس ذخیره نشد — دوباره پیستش کنید.'
      return `${String(count)} اسکرین‌شات همراه این پیش‌نویس ذخیره نشد — دوباره پیستشان کنید.`
    },
  },
  delete: {
    button: 'حذف کارت',
    body: (images: number): ReactNode =>
      images === 0
        ? 'این کار کارت را حذف می‌کند؛ تصویری ندارد.'
        : sentence(
            'این کار کارت و ',
            createElement('strong', null, `${String(images)} تصویر`),
            ' را حذف می‌کند.',
          ),
    // `FARSI_COPY_REVIEW.md` §17, approved 2026-09-17 (D-218).
    restorable: (images: number): string =>
      images === 0
        ? 'بعداً می‌توانید آن را از همین روز بازگردانی کنید.'
        : 'بعداً می‌توانید آن را همراه با تصویرهایش از همین روز بازگردانی کنید.',
    error: 'کارت حذف نشد.',
  },
} satisfies Words<typeof en>

export default fa
