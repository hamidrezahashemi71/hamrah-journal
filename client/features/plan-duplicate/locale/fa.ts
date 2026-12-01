import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §154, PROPOSED — «تکثیر» and «واگرد» are his words (queue, 2026-11-25 15:28). */
const words: Words<typeof en> = {
  duplicate: 'تکثیر',
  why: {
    orders: 'سفارشی از این پلن در متاتریدر هست، یا شاید باشد',
    state: 'این پلن پر شده، ثبت شده یا از دست رفته است',
  },
  made: 'پلن تکثیر شد',
  madeToday: 'پلن تکثیر شد، در امروز',
  undo: 'واگرد',
  undone: 'نسخهٔ تکثیرشده به سطل رفت',
  saveError: 'پلن تکثیر نشد',
  undoError: 'تکثیر برگردانده نشد',
}

export default words
