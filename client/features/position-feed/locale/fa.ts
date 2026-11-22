import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §74 — **APPROVED by the owner, 2026-10-19** (FIELD-2): «بستن 1.00 از 2.00» for a partial close, «در» before a fill's price. «نگهبان خاموش است — بدون به‌روزرسانی» and «قدیمی‌تر (N)»
 * are his words from the brief («فقط امروز» went with the box off today, UX-11 item 30); «حد ضرر» and «حد سود» the glossary's; «خرید» and «فروش» the guard's own (§61).
 */
const words: Words<typeof en> = {
  title: 'رویدادهای پوزیشن',
  open: (count: number): string => `رویدادهای پوزیشن — امروز ${String(count)}. برای باز کردن بزنید.`,
  close: 'جمع کردن رویدادهای پوزیشن',
  guardOff: 'نگهبان خاموش است — بدون به‌روزرسانی',
  empty: 'هنوز رویدادی از متاتریدر روی معامله‌های امروز نیست.',
  older: (count: number): string => `قدیمی‌تر (${String(count)})`,
  fewer: 'کمتر',
  goTo: (number: string): string => `رفتن به ${number}`,
  side: { LONG: 'خرید', SHORT: 'فروش' },
  partial: 'بستن',
  partialOf: 'از',
  at: 'در',
  closed: 'بسته شد',
  exit: 'خروج',
  level: { SL: 'حد ضرر', TP: 'حد سود' },
}

export default words
