import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * «خبر» and «برنامهٔ خبر» are his own words (WRAP-2, 2026-10-14), and so are «ببند یا سربه‌سر» and «و 5 رویداد دیگر»
 * (BUG-1); §64 is **APPROVED**, `planGroup` is §65, **PROPOSED**; `quiet` and `unknown` are his own words from BUG-2's brief, §66, **PROPOSED**. «ساعت بروکر» is §40's. Release names stay as
 * MetaTrader gives them, in Latin.
 */
const words: Words<typeof en> = {
  badge: (count: number): string => (count > 1 ? `خبر ×${String(count)}` : 'خبر'),
  tooltip: (local: string, name: string, currency: string, broker: string): string => `${local} ${name} (${currency}) — ${broker} ساعت بروکر`,
  plan: 'برنامهٔ خبر',
  planLine: (name: string, local: string, flatBy: string): string => `${name} · ${local} · ${flatBy} ببند یا سربه‌سر`,
  more: (count: number): string => `و ${String(count)} رویداد دیگر`,
  planGroup: (local: string, names: readonly string[]): string => `${local} · ${names.join('، ')}`,
  quiet: 'امروز خبر مهمی نیست',
  unknown: 'تقویم خبر در دسترس نیست',
  later: (local: string): string => `خبر امروز ساعت ${local} — وزن فعلاً 1.00`,
}

export default words
