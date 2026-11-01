import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §104, PROPOSED — his words from the brief are «بریک‌اوت: فشردگی … · … تاچ · کانال · جا …R · لندن · خبر …» and
 * «بریک‌اوت: نامعلوم»; the rest are proposed. Figures Latin (UX rule 5).
 */
const words: Words<typeof en> = {
  lead: 'بریک‌اوت:',
  unknown: 'بریک‌اوت: نامعلوم',
  compression: (ratio: string): string => `فشردگی ${ratio}`,
  touches: (count: number): string => `${String(count)} تاچ`,
  approach: { SPIKE: 'اسپایک', CHANNEL: 'کانال', NONE: 'بی‌رویکرد' },
  room: (r: string): string => `جا ${r}R`,
  session: { ASIA: 'آسیا', LONDON_OPEN: 'شروع لندن', LONDON: 'لندن', NY_OPEN: 'شروع نیویورک', NY: 'نیویورک', OTHER: 'خارج از سشن' },
  news: {
    ahead: (minutes: number): string => `خبر ${String(minutes)} دقیقه دیگر`,
    since: (minutes: number): string => `${String(minutes)} دقیقه پس از خبر`,
    now: 'هم‌زمان با خبر',
  },
  link: {
    line: (time: string): string => `پیوند خودکار به #analysis ساعت ${time}`,
    undo: 'برداشتن',
    done: 'پیوند #analysis برداشته شد',
    failed: 'پیوند برداشته نشد — دوباره امتحان کنید',
  },
}

export default words
