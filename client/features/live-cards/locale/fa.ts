import type en from './en.ts'

/** §110, PROPOSED. */
const words: typeof en = {
  draft: 'پیش‌نویس',
  draftHint: 'از ویرایش شما روی معاملهٔ باز ساخته شد؛ تا آن را ویرایش نکنید پیش‌نویس می‌ماند.',
  tradeOf: (day: string, time: string) => `از معاملهٔ ${day} ${time}`,
}

export default words
