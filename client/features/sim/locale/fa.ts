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
  replayDown: 'شبیه‌ساز جواب نمی‌دهد — به «کار» بروید و دوباره به «شبیه‌ساز» برگردید.',
  slippage: (points: string): string => `لغزش ${points} پوینت`,
  manual: {
    open: 'معاملهٔ دستی',
    lots: 'حجم',
    sl: 'حد ضرر',
    tp: 'حد سود',
    buy: 'خرید',
    sell: 'فروش',
    close: 'بستن',
    opened: (side: string, lots: string, price: string): string => `${side} ${lots} در ${price}`,
    refused: (why: string): string => `رد شد: ${why}`,
    bad: (what: string): string => `${what} با رقم‌های این نماد عدد درستی نیست`,
    replayDown: 'شبیه‌ساز جواب نمی‌دهد',
  },
  playedDay: 'روز بازی',
  progress: 'جلسه از 01:00 تا 23:59',
  result: {
    open: 'نتیجهٔ روز',
    title: 'نتیجهٔ جلسه',
    tag: 'شبیه‌ساز',
    loading: 'در حال خواندن روز…',
    failed: (why: string): string => `نتیجه خوانده نشد: ${why}`,
    nextDay: 'روز بعد',
    close: 'بستن',
  },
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
