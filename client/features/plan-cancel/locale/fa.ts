import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §138, APPROVED 2026-11-20 — his own words where he wrote them («لغو ساختاری (اختیاری)», «لمس 3560.00», «چرا», «ساعت انقضا»,
 * «ابطال بعد از پر شدن»); the kinds in §100's words («بسته‌شدن M5», «معامله»); the rest to his ruling.
 */
const words: Words<typeof en> = {
  box: {
    title: 'لغو ساختاری (اختیاری)',
    level: 'لغو با لمس',
    why: 'چرا',
    expiry: 'ساعت انقضا',
    expiryHint: 'ساعت بروکر، HH:MM. «متاتریدر» با همین ساعت باز می‌شود؛ پلنی که فرستاده نشود در این ساعت منقضی می‌شود.',
    expiryPlaceholder: 'HH:MM',
    invalidation: 'ابطال بعد از پر شدن',
    kindLabel: 'نوع ابطال',
    kinds: { M5_CLOSE_BEYOND: 'بسته‌شدن M5', TRADES_BEYOND: 'معامله' },
    invalidationLevel: 'سطح ابطال',
    fromStructure: 'از ساختار',
    manual: 'دستی',
  },
  summary: {
    level: (level: string): string => `لمس ${level}`,
    expiry: (time: string): string => `تا ${time}`,
    invalidation: {
      M5_CLOSE_BEYOND: { LONG: (level: string): string => `ابطال: بسته‌شدن M5 زیر ${level}`, SHORT: (level: string): string => `ابطال: بسته‌شدن M5 بالای ${level}` },
      TRADES_BEYOND: { LONG: (level: string): string => `ابطال: معامله زیر ${level}`, SHORT: (level: string): string => `ابطال: معامله بالای ${level}` },
    },
  },
  refuse: {
    equalsEntry: 'سطح لغو ساختاری همان قیمت ورود است — آن را بالا یا پایین ورود بگذارید.',
    needsEntry: 'لغو ساختاری با قیمت ورود سنجیده می‌شود — اول قیمت ورود را بنویسید.',
    reasonAlone: '«چرا» بدون سطح ذخیره نمی‌شود — سطح را بنویسید یا «چرا» را پاک کنید.',
    reasonLong: 'حداکثر 200 نویسه.',
    passed: (bid: string): string => `قیمت از این سطح گذشته است (Bid ${bid}).`,
    expiry: 'ساعتی به شکل HH:MM، ساعت بروکر.',
    invKind: 'نوعش را انتخاب کنید.',
    invSide: { LONG: 'برای خرید، ابطال در قیمت ورود یا زیر آن است.', SHORT: 'برای فروش، ابطال در قیمت ورود یا بالای آن است.' },
  },
  card: {
    line: (level: string): string => `لغو ساختاری: لمس ${level}`,
    until: (time: string): string => `تا ${time} بروکر`,
    expiryOnly: (time: string): string => `ساعت انقضا: ${time} بروکر`,
    spent: 'یک بار لمس شده — دیگر زیر نظر نیست',
    mismatch: (parts: string): string => `سفارش زنده این شرط پلن را ندارد: ${parts}`,
  },
}

export default words
