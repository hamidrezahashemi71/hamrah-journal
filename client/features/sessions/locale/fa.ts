import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §76 — PROPOSED (FIELD-3). The five names and «سشن‌های معاملاتی» are his words from the brief; «بازار بسته» is §75's,
 * approved. The countdown's figures are Latin (`no-locale-digits.test.ts`, CLAUDE.md UX rule 5) — the brief's «۲ س ۱۷ د»
 * as «2 س 17 د», his Q1.
 */
const WEEKDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'] as const

const words: Words<typeof en> = {
  title: 'سشن‌های معاملاتی',
  names: {
    sydney: 'سیدنی',
    tokyo: 'توکیو',
    london: 'لندن',
    new_york: 'نیویورک',
    london_new_york: 'همپوشانی لندن/نیویورک',
  },
  left: (hours: number, minutes: number): string => (hours > 0 ? `${String(hours)} س ${String(minutes)} د` : `${String(minutes)} د`),
  starts: (time: string, weekday: number | null): string => (weekday === null ? `شروع ${time}` : `شروع ${WEEKDAYS[weekday] ?? ''} ${time}`),
  closed: 'بازار بسته',
  close: 'جمع کردن سشن‌ها',
  rail: (active: number): string => `سشن‌های معاملاتی — ${String(active)} باز. برای باز کردن بزنید.`,
  // «سشن‌ها» is his word from the brief; the save words are §70's, approved.
  settings: {
    title: 'سشن‌ها',
    intro: 'یادداشتی کوتاه برای هر سشن؛ با نگه داشتن نشانگر روی خط آن سشن کنار روز دیده می‌شود.',
    save: 'ذخیره',
    saving: 'در حال ذخیره…',
    saved: 'ذخیره شد.',
    saveError: 'ذخیره نشد.',
    loadError: 'یادداشت‌ها خوانده نشد.',
  },
}

export default words
