import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §37 — **APPROVED by the owner, 2026-10-10.** The EA is `ثبت‌کننده` everywhere, never `رکوردر`
 * (his ruling). Vocabulary: `حد ضرر` and `حد سود` (the brief's glossary), `ترمینال` (§22). Prices and durations stay Latin.
 */
const words: Words<typeof en> = {
  whenSet: 'حد ضرر اولیه',
  source: {
    ORDER: 'همراه سفارش ورود',
    RECORDER: 'از ثبت‌کننده',
    TERMINAL_LOG: 'از لاگ همین ترمینال',
  },
  withoutStop: (duration: string) => `${duration} بدون حد ضرر`,
  startup: 'دیده‌شده هنگام روشن شدن ثبت‌کننده',
  atClose: 'حد ضرر هنگام بستن',
  atCloseNote: 'ممکن است با حد ضرر اولیه فرق داشته باشد',
  stop: 'حد ضرر',
  target: 'حد سود',
  units: { h: 'ساعت', min: 'دقیقه', s: 'ثانیه' },
}

export default words
