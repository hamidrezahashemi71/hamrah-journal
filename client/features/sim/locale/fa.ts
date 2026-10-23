import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §83 — **PROPOSED, for the owner's ruling** (SIM-1). «همراه — شبیه‌ساز» is the brief's; the rest
 * is his to correct. «کندل» for one M1 bar, as he says it of the chart.
 */
const fa: Words<typeof en> = {
  name: 'شبیه‌ساز',
  windowTitle: 'همراه — شبیه‌ساز',
  bar: 'ساعت شبیه‌ساز',
  clock: 'ساعت بروکر',
  play: 'پخش',
  pause: 'توقف',
  speed: 'سرعت',
  step: 'یک کندل',
  nextDay: 'روز بعد',
  hideDates: 'پنهان کردن تاریخ',
  quote: (bid: string, ask: string): string => `Bid ${bid} · Ask ${ask}`,
  replayDown: 'شبیه‌ساز جواب نمی‌دهد — آن را با pnpm sim راه‌اندازی کنید.',
  weekdays: {
    sunday: 'یکشنبه',
    monday: 'دوشنبه',
    tuesday: 'سه‌شنبه',
    wednesday: 'چهارشنبه',
    thursday: 'پنجشنبه',
    friday: 'جمعه',
    saturday: 'شنبه',
  },
}

export default fa
