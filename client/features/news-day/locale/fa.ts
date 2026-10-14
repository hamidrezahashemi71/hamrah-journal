import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * «خبر» and «برنامهٔ خبر» are his own words (WRAP-2, 2026-10-14), and so is «ببند یا سربه‌سر»; the rest is §64,
 * **PROPOSED**. «ساعت بروکر» is §40's. Release names stay as MetaTrader gives them, in Latin.
 */
const words: Words<typeof en> = {
  badge: (count: number): string => (count > 1 ? `خبر ×${String(count)}` : 'خبر'),
  tooltip: (local: string, name: string, currency: string, broker: string): string => `${local} ${name} (${currency}) — ${broker} ساعت بروکر`,
  plan: 'برنامهٔ خبر',
  planLine: (name: string, local: string, flatBy: string): string => `${name} · ${local} · ${flatBy} ببند یا سربه‌سر`,
  later: (local: string): string => `خبر امروز ساعت ${local} — وزن فعلاً 1.00`,
}

export default words
