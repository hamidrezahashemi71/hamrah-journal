import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §154, APPROVED 2026-12-01 — «تکثیر» and «واگرد» are his words (2026-11-25 15:28), and «در روز امروز» is his (2026-12-01). */
const words: Words<typeof en> = {
  duplicate: 'تکثیر',
  why: {
    orders: 'سفارشی از این پلن در متاتریدر هست، یا شاید باشد',
    state: 'این پلن پر شده، ثبت شده یا از دست رفته است',
  },
  made: 'پلن تکثیر شد',
  madeToday: 'پلن تکثیر شد، در روز امروز',
  undo: 'واگرد',
  undone: 'نسخهٔ تکثیرشده به سطل رفت',
  saveError: 'پلن تکثیر نشد',
  undoError: 'تکثیر برگردانده نشد',
}

export default words
