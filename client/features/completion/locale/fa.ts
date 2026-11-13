import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §125 — PROPOSED, for the owner's ruling (PLAYS-1B item 1). «پلی» and «بدون پلی» are his (PLAY-1A's
 * brief); a plan's states are the day review's line («پر شد · گرفته نشد · پر نشد · باز»), UX-8 A6's chip («کنار گذاشته
 * شد», §121) and his «از دست رفت».
 */
const fa = {
  title: 'تکمیل داده‌ها',
  remaining: (n: number): string => `بدون پلی: ${String(n)} مانده`,
  hint: 'برای هر کدام یک انتخاب. پلی‌ای که گذاشته‌اید هرگز عوض نمی‌شود؛ پلنِ یک معامله اگر پلی نداشته باشد، همان را می‌گیرد.',
  empty: 'همهٔ معامله‌ها و پلن‌های این بازه پلی دارند.',
  state: {
    OPEN: 'باز',
    CLOSED: 'بسته شد',
    FILLED: 'پر شد',
    NOT_TAKEN: 'گرفته نشد',
    NOT_FILLED: 'پر نشد',
    WITHDRAWN: 'کنار گذاشته شد',
    MISSED: 'از دست رفت',
  },
  kept: 'این کارت پلی دارد — همان ماند',
  loadError: (why: string): string => `کارت‌ها خوانده نشد: ${why}`,
  accountsError: (why: string): string => `حساب‌ها خوانده نشد: ${why}`,
} satisfies Words<typeof en>

export default fa
