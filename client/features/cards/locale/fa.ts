import { createElement, type ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * Approved by the owner in `FARSI_COPY_REVIEW.md` §2, §3 and §9 (D-162). A figure inside a Farsi sentence —
 * a clock time, a count — is isolated, so the sentence runs right to left around it.
 */
const fa = {
  actions: {
    edit: 'ویرایش',
    delete: 'حذف',
  },
  picker: {
    new: 'جدید',
    shortcut: (hashtag: string, digit: string): string => `${hashtag}، میانبر ${digit}`,
  },
  kinds: {
    newTitle: (label: string): string => `${label} جدید`,
    editTitle: (label: string): string => `ویرایش ${label}`,
    recordTitle: (label: string): string => `ثبت ${label}`,
    add: (label: string): string => `افزودن ${label}`,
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
    timeframe: 'تایم‌فریم',
    moneyHint: 'حداکثر دو رقم اعشار، مثلاً 125.50',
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
    keep: 'نگه‌داشتن',
    deleting: 'در حال حذف…',
    button: 'حذف کارت',
    counting: 'در حال شمارش آنچه حذف می‌شود…',
    body: (images: number): ReactNode =>
      images === 0
        ? 'این کار کارت را حذف می‌کند؛ تصویری ندارد.'
        : sentence(
            'این کار کارت و ',
            createElement('strong', null, `${String(images)} تصویر`),
            ' را، همراه با فایل تصویرها روی دیسک، حذف می‌کند.',
          ),
    cannotUndo: 'این کار برگشت‌پذیر نیست.',
    countError: 'شمارش آنچه حذف می‌شود ممکن نشد:',
    error: 'کارت حذف نشد.',
  },
} satisfies Words<typeof en>

export default fa
