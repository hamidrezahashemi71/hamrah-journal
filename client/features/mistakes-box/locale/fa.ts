import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §113, PROPOSED. «خرید» and «فروش» are the guard's own (§61), «برای باز کردن بزنید» the position feed's rail (§74); the
 * rest proposed. Figures Latin (UX rule 5).
 */
const words: Words<typeof en> = {
  title: 'اشتباه‌های این روز',
  close: 'جمع کردن اشتباه‌های این روز',
  rail: (count: number): string => `اشتباه‌های این روز — ${String(count)}. برای باز کردن بزنید.`,
  goTo: (time: string): string => `رفتن به معاملهٔ ${time}`,
  side: { LONG: 'خرید', SHORT: 'فروش' },
}

export default words
