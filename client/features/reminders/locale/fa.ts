import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * «یادآور» on a #note (FIELD-1C) — `FARSI_COPY_REVIEW.md` §70, **PROPOSED**. «یادآور», «دیرکرد» and «ارسال نشد» are his
 * own words from the brief; «تلگرام» and «مرورگر» are §61's. Figures and times stay Latin.
 */
const fa: Words<typeof en> = {
  button: 'یادآور',
  buttonHint: 'بعداً این یادداشت یادآوری شود — در همین مرورگر، در تلگرام، یا هر دو.',
  title: 'یادآور',
  on: 'یادآوری شود',
  date: 'تاریخ',
  time: 'ساعت',
  timeHint: '24 ساعته، مثل 14:30 — به ساعت خودتان.',
  repeat: 'تکرار',
  repeats: { none: 'یک بار', daily: 'هر روز', weekdays: 'روزهای کاری (دوشنبه تا جمعه)' },
  channels: 'یادآوری با',
  browser: 'اعلان مرورگر',
  telegram: 'تلگرام',
  browserNote: 'اعلان مرورگر فقط وقتی می‌آید که ژورنال در همین مرورگر باز باشد.',
  browserDenied: 'این مرورگر اجازهٔ اعلان نمی‌دهد، پس فقط تلگرام آن را یادآوری می‌کند.',
  problem: {
    time: 'تاریخ و ساعتی مثل 14:30 وارد کنید.',
    past: 'این زمان گذشته است — زمان دیرتری انتخاب کنید.',
    channel: 'دست‌کم یکی را انتخاب کنید: مرورگر یا تلگرام.',
  },
  save: 'ذخیره',
  saving: 'در حال ذخیره…',
  remove: 'حذف یادآور',
  error: 'یادآور ذخیره نشد.',
  list: 'یادآورها',
  empty: 'یادآوری ندارید. روی یک یادداشت، «یادآور» را بزنید.',
  snooze: '10 دقیقه بعد',
  done: 'دیده شد', // UX-11 item 27 — §143, APPROVED 2026-11-22 (was «انجام شد»)
  late: 'دیرکرد',
  unsent: 'ارسال نشد',
  bell: (when: string): string => `یادآور ساعت ${when}`,
  notification: 'همراه — یادآور',
}

export default fa
