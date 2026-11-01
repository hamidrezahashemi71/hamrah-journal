import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §107 — **PROPOSED, for the owner's ruling** (SIG-C). His brief's line is «سلامت لبه ۶۰ روز: +9.8R · ۱۱ روز ترند · افت
 * ۵.۱٪» and «نمونه کم»; the digits are Latin here (UX rule 5, `no-locale-digits.test.ts`), R and % to two places as
 * every other R in the journal. The rest is proposed.
 */
const words: Words<typeof en> = {
  health: (days: number, r: string, trendDays: number, drawdown: string): string =>
    `سلامت لبه ${String(days)} روز: ${r} · ${String(trendDays)} روز ترند · افت ${drawdown}`,
  few: 'نمونه کم',
  week: (money: string, currency: string, r: string, trades: number): string =>
    `فاصلهٔ اجرا، هفتهٔ گذشته: ${money} ${currency} · ${r} · ${String(trades)} معامله`,
  trade: (entry: string, exit: string, outcome: string, r: string, money: string, currency: string): string =>
    `بک‌تست: ورود ${entry} · خروج ${exit} (${outcome}) — فاصله ${r} · ${money} ${currency}`,
  tradeUnfilled: (r: string, money: string, currency: string): string => `بک‌تست: پر نشد — فاصله ${r} · ${money} ${currency}`,
  outcome: { TARGET: 'هدف', STOP: 'استاپ', BE: 'سربه‌سر', TIME: 'پایان روز' },
}

export default words
