import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §156 — APPROVED by the owner, 2026-12-02 (PAUSE-1). «مکث» and «تا خودم ادامه دهم» are his words (2026-11-25 15:39). */
const fa: Words<typeof en> = {
  pause: {
    name: 'مکث',
    hint: 'تا ادامه یا تا ساعتی که انتخاب می‌کنید: نه پلن تازه، نه ارسال. سفارش‌های داخل متاتریدر و پوزیشن‌های باز دست نمی‌خورند.',
  },
  resume: { name: 'ادامه', hint: 'مکث را همین حالا تمام می‌کند' },
  menu: {
    heading: 'مکث معامله',
    note: 'سفارش‌های داخل متاتریدر و پوزیشن‌های باز دست نمی‌خورند.',
    open: 'تا خودم ادامه دهم',
    openLine: 'حداکثر تا پایان روز معاملاتی',
    timed: (minutes: string, at: string): string => `${minutes} دقیقه — تا ${at}`,
    until: 'تا ساعت …',
    field: { broker: 'ساعت بروکر', local: 'ساعت' },
    yourTime: (local: string): string => `${local} به وقت شما`,
    press: 'مکث',
    shut: (end: string): string => `بعد از پایان روز معاملاتی (${end})`,
    fieldError: (end: string): string => `ساعتی بعد از اکنون و پیش از ${end}`,
  },
  refused: {
    PAUSED: 'روز همین حالا در مکث است',
    DAY_ENDED: 'روز تمام شده — مکث لازم نیست',
    NOT_PAUSED: 'روز در مکث نیست',
    NO_CLOCK: 'ساعت متاتریدر امروز هنوز خوانده نشده — فعلاً مکث نمی‌شود',
  },
  failed: { pause: 'مکث ذخیره نشد', resume: 'مکث تمام نشد' },
  state: {
    timed: (at: string): string => `مکث تا ${at}`,
    open: 'مکث',
    tip: (from: string, at: string, local: string): string => `از ${from} · تا ${at} (${local} به وقت شما)`,
  },
  early: {
    title: (at: string): string => `ادامه پیش از ${at}؟`,
    line: (at: string, left: string): string => `تا ${at} مکث کرده‌اید — ${left} دقیقه مانده.`,
    stay: 'در مکث بمان',
    now: 'همین حالا ادامه',
  },
  birth: {
    timed: (at: string): string => `روز تا ${at} در مکث است — تا آن وقت پلن تازه ساخته نمی‌شود.`,
    open: 'روز در مکث است — تا ادامه ندهید پلن تازه ساخته نمی‌شود.',
    kept: 'متن شما نگه داشته می‌شود.',
    ended: 'روز تمام شده — تا پایان روز معاملاتی هیچ پلنی فرستاده نمی‌شود.', // §179, APPROVED — §156 row 24's sentence
  },
  openedInPause: 'در مکث باز شد',
  brokerAt: (time: string): string => `${time} بروکر`,
}

export default fa
