import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §76 — **APPROVED by the owner, 2026-10-20** (PROP-1's brief, D-643): Q1 «2 س 17 د» stands, Q2 the weekday before a
 * start («شروع دوشنبه 00:30»), Q3 «+2 دیگر» stands, Q4 the Settings intro shortened to his «یک خط برای هر سشن؛ راهنمای
 * خط آن سشن». The five names and «سشن‌های معاملاتی» are his words from the brief; «بازار بسته» is §75's. The countdown's
 * figures are Latin (`no-locale-digits.test.ts`, CLAUDE.md UX rule 5).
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
    intro: 'یک خط برای هر سشن؛ راهنمای خط آن سشن',
    save: 'ذخیره',
    saving: 'در حال ذخیره…',
    saved: 'ذخیره شد.',
    saveError: 'ذخیره نشد.',
    loadError: 'یادداشت‌ها خوانده نشد.',
  },
}

export default words
