import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §90 — **PROPOSED, for the owner's ruling** (WAIT-1, D-785…). «فهرست انتظار», «شروع», «تمام», «رد» and «وقت انتظار —
 * بالاترین کار را بردار» are his words from the brief; the rest are proposed. Figures are Latin (UX rule 5).
 */
const words: Words<typeof en> = {
  title: 'فهرست انتظار',
  close: 'جمع کردن فهرست انتظار',
  rail: 'فهرست انتظار. برای باز کردن بزنید.',
  idle: 'وقت انتظار — بالاترین کار را بردار',
  minutes: (minutes: number): string => `${String(minutes)}′`,
  kinds: { PROJECT: 'پروژه', STUDY: 'مطالعه', BODY: 'بدن', LIFE: 'زندگی', NONE: 'بدون نوع' },
  start: 'شروع',
  remind: 'یادآوری در پایان',
  done: 'تمام',
  skip: 'رد',
  left: (minutes: number): string => `${String(minutes)}′ مانده`,
  timeUp: 'وقت تمام',
  empty: 'فهرست خالی است. یک کار کوتاه دور از چارت اضافه کنید.',
  add: 'افزودن',
  edit: 'ویرایش',
  delete: 'حذف',
  form: {
    title: 'کار',
    note: 'یادداشت',
    kind: 'نوع',
    minutes: 'دقیقه',
    save: 'ذخیره',
    cancel: 'انصراف',
    tooLong: 'حداکثر 80 نویسه.',
    blank: 'کار را بنویسید.',
  },
  confirmDelete: 'این کار حذف شود؟',
  reminders: (count: number): string => `${String(count)} یادآورش هم حذف می‌شود.`,
  countError: 'شمارش آنچه با آن حذف می‌شود ممکن نشد.',
  keep: 'نگه دار',
  move: 'برای جابه‌جایی بکشید',
  stripLabel: 'انتظار:',
  review: {
    label: 'کارهای انتظار انجام‌شده',
    line: (count: number, minutes: number): string => `${String(count)} (${String(minutes)} دقیقه)`,
  },
  loadError: 'فهرست انتظار خوانده نشد.',
  saveError: 'ذخیره نشد.',
}

export default words
