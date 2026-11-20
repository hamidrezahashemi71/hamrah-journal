import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §139 (UX-11 item 28), PROPOSED — his words for the switch («پلن تازه روی چارت نشان داده شود»). */
const fa: Words<typeof en> = {
  settings: {
    title: 'پلن روی چارت',
    switch: 'پلن تازه روی چارت نشان داده شود',
    switchHint: 'یک بار عمل می‌کند، هنگام نخستین ذخیرهٔ پلن — هر که آن را ساخته باشد. پلنی که خاموشش کرده‌اید خاموش می‌ماند؛ نماد چارت روی کارت هنوز هر پلن را جدا روشن یا خاموش می‌کند.',
    machine: 'این تنظیم همین رایانه است — در پشتیبان نیست.',
    loadError: 'تنظیم چارت خوانده نشد.',
    saveError: 'تنظیم چارت ذخیره نشد',
  },
}

export default fa
