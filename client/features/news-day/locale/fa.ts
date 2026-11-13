import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * «خبر» and «برنامهٔ خبر» are his own words (WRAP-2, 2026-10-14), and so are «ببند یا سربه‌سر» and «و 5 رویداد دیگر»
 * (BUG-1), and so are WRAP-3-LIVE's «بروکر · تهران · دقیقه دیگر · در پنجره» (§87); §64 is **APPROVED**, `planGroup` is §65, **PROPOSED**; `quiet` and `unknown` are his own words from BUG-2's brief, §66, **PROPOSED**. «ساعت بروکر» is §40's. Release names stay as
 * MetaTrader gives them, in Latin.
 */
const words: Words<typeof en> = {
  badge: (count: number): string => (count > 1 ? `خبر ×${String(count)}` : 'خبر'),
  tooltip: (local: string, name: string, currency: string, broker: string): string => `${local} ${name} (${currency}) — ${broker} ساعت بروکر`,
  plan: 'برنامهٔ خبر',
  planLine: (name: string, clocks: string, flatBy: string): string => `${name} · ${clocks} · ${flatBy} ببند یا سربه‌سر`,
  brokerClock: (hhmm: string): string => `${hhmm} بروکر`,
  localClock: (hhmm: string, zone: string): string => `${hhmm} ${zone}`,
  inMinutes: (minutes: number): string => `${String(minutes)} دقیقه دیگر`,
  inWindow: 'در پنجره',
  more: (count: number): string => `و ${String(count)} رویداد دیگر`,
  planGroup: (local: string, names: readonly ReactNode[]): ReactNode => sentence(`${local} · `, ...names.flatMap((name, at) => (at === 0 ? [name] : ['، ', name]))),
  // §122 (GREEN-4), PROPOSED.
  importance: { HIGH: 'مهم', MEDIUM: 'متوسط' },
  legend: '● مهم: پنجرهٔ ±15 دقیقه و هشدارها برای این‌هاست · ○ متوسط: فقط این‌جا دیده می‌شود — نه چیزی را می‌بندد، نه درجه می‌دهد، نه هشدار',
  quiet: 'امروز خبر مهمی نیست',
  unknown: 'تقویم خبر در دسترس نیست',
  later: (local: string): string => `خبر امروز ساعت ${local} — وزن فعلاً 1.00`,
}

export default words
