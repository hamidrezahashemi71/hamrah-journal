import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §104, approved 2026-11-01 — his words from the brief are «بریک‌اوت: فشردگی … · … تاچ · کانال · جا …R · لندن · خبر …» and
 * «بریک‌اوت: نامعلوم»; his rulings «بدون رویکرد» and «خبر … دقیقهٔ دیگر» / «خبر … دقیقه پیش». Figures Latin (UX rule 5).
 */
const words: Words<typeof en> = {
  lead: 'بریک‌اوت:',
  unknown: 'بریک‌اوت: نامعلوم',
  compression: (ratio: string): string => `فشردگی ${ratio}`,
  touches: (count: number): string => `${String(count)} تاچ`,
  approach: { SPIKE: 'اسپایک', CHANNEL: 'کانال', NONE: 'بدون رویکرد' },
  room: (r: string): string => `جا ${r}R`,
  session: { ASIA: 'آسیا', LONDON_OPEN: 'شروع لندن', LONDON: 'لندن', NY_OPEN: 'شروع نیویورک', NY: 'نیویورک', OTHER: 'خارج از سشن' },
  news: {
    ahead: (minutes: number): string => `خبر ${String(minutes)} دقیقهٔ دیگر`,
    since: (minutes: number): string => `خبر ${String(minutes)} دقیقه پیش`,
    now: 'هم‌زمان با خبر',
  },
  /** §105, approved 2026-11-01 — BRK-2's stamp on a #plan; «ادامه نداد» and «شکست کاذب» his, no lead word. */
  outcome: {
    FOLLOWED: 'ادامه داد',
    STOPPED: 'ادامه نداد',
    FAILED: 'شکست کاذب',
    NO_TRIGGER: 'فعال نشد',
    max: (r: string): string => `حداکثر ${r}R`,
  },
  link: {
    line: (time: string): string => `پیوند خودکار به #analysis ساعت ${time}`,
    undo: 'برداشتن',
    done: 'پیوند #analysis برداشته شد',
    failed: 'پیوند برداشته نشد — دوباره امتحان کنید',
  },
}

export default words
