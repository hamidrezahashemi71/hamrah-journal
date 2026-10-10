import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §40 — **PROPOSED (5L-A), awaiting the owner's ruling.** Vocabulary from approved sections:
 * `حد ضرر`, `سقف ضرر روزانه` (§14), `ریسک هر معامله`, `متاتریدر`, `رابط` (§22), `ساعت بروکر`, `معامله`, `حساب`, `ژورنال`.
 * «نگهبان زنده» for *live guard* is new, and is the section's first question. Figures stay Latin and isolated.
 */
const words: Words<typeof en> = {
  title: 'نگهبان زنده',
  rule: {
    R1: (percent: string, loss: string, limit: string): ReactNode =>
      sentence('ضرر امروز به ', ltr(`${percent}%`), ' سقف ضرر روزانهٔ شما رسید: ', ltr(loss), ' از ', ltr(limit), '.'),
    R2: (symbol: string, lots: string): ReactNode =>
      sentence(ltr(symbol), ' با حجم ', ltr(lots), ' لات بعد از پر شدن سقف ضرر روزانه باز شد.'),
    R3: (symbol: string, duration: string): ReactNode => sentence(ltr(symbol), ' ', ltr(duration), ' است که حد ضرر ندارد.'),
    R4: (symbol: string, side: string, risk: string, limit: string): ReactNode =>
      sentence('ریسک باز روی ', ltr(symbol), ' (', side, ') ', ltr(risk), ' است — بیشتر از ', ltr(limit), ' ریسک هر معاملهٔ شما.'),
    R5: (symbol: string, duration: string, loss: string, minutes: string): ReactNode =>
      sentence(ltr(symbol), ' ', ltr(duration), ' بعد از ضرر ', ltr(loss), ' باز شد — داخل بازهٔ ', ltr(minutes), ' دقیقه‌ای شما.'),
    R6: (trades: string, max: string): ReactNode => sentence('معاملهٔ ', ltr(trades), ' امروز — سقف شما ', ltr(max), ' معامله است.'),
    R7: (symbol: string, at: string, from: string, to: string): ReactNode =>
      sentence(ltr(symbol), ' ساعت ', ltr(at), ' باز شد، بیرون از ساعت‌های مجاز شما (', ltr(`${from}–${to}`), ').'),
    R8: (drawdown: string, peak: string): ReactNode =>
      sentence('دارایی حساب ', ltr(drawdown), ' پایین‌تر از بالاترین موجودیِ بسته‌شدهٔ حساب (', ltr(peak), ') است. ریسک هر معامله نصف می‌شود.'),
    other: (rule: string): ReactNode => sentence('قانون ', ltr(rule), ' فعال شد.'),
  },
  legs: (count: string): ReactNode => sentence(ltr(count), ' معاملهٔ باز با هم.'),
  halved: 'تا وقتی حساب در افت است، این سقف نصف می‌شود.',
  side: { LONG: 'خرید', SHORT: 'فروش' },
  units: { h: 'ساعت', min: 'دقیقه', s: 'ثانیه' },
  guard: {
    starting: 'نگهبان زنده در حال شروع است…',
    watching: (at: string): ReactNode => sentence('نگهبان زنده متاتریدر را زیر نظر دارد — آخرین بررسی ', ltr(at), '.'),
    otherAccount: 'نگهبان زنده حساب دیگری را زیر نظر دارد: متاتریدر به آن وارد شده است.',
    connector: 'نگهبان زنده کار نمی‌کند: رابط متاتریدر پاسخ نمی‌دهد.',
    terminal: 'نگهبان زنده منتظر است: متاتریدر اجرا نیست.',
    route: 'نگهبان زنده کار نمی‌کند: رابط متاتریدر از ژورنال قدیمی‌تر است. رابط را دوباره اجرا کنید.',
    unreadable: 'نگهبان زنده پاسخ متاتریدر را نتوانست بخواند، پس چیزی بررسی نمی‌شود.',
    unbound: (login: string): ReactNode =>
      sentence('نگهبان زنده بیکار است: متاتریدر روی حساب ', ltr(login), ' است که به هیچ حسابی در ژورنال وصل نیست.'),
    clock: 'نگهبان زنده منتظر است: ساعت بروکر هنوز برای این حساب سنجیده نشده است.',
    unavailable: (rules: string): ReactNode =>
      sentence('الان بررسی نمی‌شود، چون معامله‌های متاتریدر خوانده نشد: ', ltr(rules), '.'),
    unpriced: (symbols: string): ReactNode => sentence('ریسک ', ltr(symbols), ' حساب نمی‌شود: ژورنال ابزاری برای آن ندارد.'),
  },
}

export default words
