import { APPROX_LABELS } from '../../../../shared/plan-lines/approx.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §115 — APPROVED by the owner, 2026-11-20 (PREP-1); §121 Q3 «تارگت ساختاری:». «اختلاف محاسبه…» is the spec's own sentence, his words. */
const fa = {
  record: (label: string, ratio: string, move: string): string => `SIG-A: ${label} · ${ratio} · ${move} ATR`,
  noRecord: 'SIG-A: هنوز خوانشی از امروز ندارد',
  labels: { UP: 'ترند صعودی', DOWN: 'ترند نزولی', RANGE: 'رنج', UNKNOWN: 'نامعلوم' },
  differ: 'اختلاف محاسبه با اندیکاتور — یکی خطا دارد',
  differBy: (delta: string): string => `(نسبت ${delta} فاصله)`,
  side: (trend: string, from: string): string => `سمت پلن‌ها: ${trend} (${from})`,
  from: { CALL: 'ساختار شما', PROPOSAL: 'پیشنهاد SIG-A', INDICATOR: 'اندیکاتور' },
  confirm: 'تأیید پرپ',
  confirming: 'در حال ثبت…',
  confirmed: (time: string): string => `پرپ ساعت ${time} تأیید شد`,
  saved: 'پرپ تأیید شد.',
  failed: 'ذخیره نشد — دوباره امتحان کنید.',
  plan: {
    level: (name: string, price: string, touches: string): string => `${name} ${price} ×${touches} — پرپ خودکار 09:30`,
    // UX-8 A1 (§121): the approximate figures in the plan's text — the boxes stay empty until the trigger.
    entry: (price: string, how: string): string => `${APPROX_LABELS.entry.fa} ${price} — ${how}`,
    how: { PLAY_1: 'لیمیت روی لبهٔ کندل Key، بعد از تریگر', PLAY_2: 'تاچ دوم + کندل برگشتی، بعد از تریگر' },
    stopTrend: (price: string, sign: string, atr5: string, atr1: string): string =>
      `${APPROX_LABELS.stop.fa} ${price} (لبه ${sign} 1.0×ATR5 ${atr5}) — قطعی: کندل قبل از Signal ${sign} 1.0×ATR1 (${atr1})`,
    stopRange: (price: string, sign: string, atr5: string): string => `${APPROX_LABELS.stop.fa} ${price} (لبه ${sign} 1.0×ATR5 ${atr5})`,
    target: (sign: string, price: string): string => `تارگت ≈ ورود ${sign} 2R → ${price}`,
    structuralMM: (price: string): string => `تارگت ساختاری: ${price} (MM)`,
    structuralEdge: (price: string, kind: string): string => `تارگت ساختاری: ${price} (لبهٔ مقابل ${kind})`,
    // UX-8 A4: a trend day's level behind the 09:30 close — his own words.
    behind: { LONG: 'اگر قیمت به این‌جا برگردد ساختار صعودی باطل است — PLAY-2', SHORT: 'اگر قیمت به این‌جا برگردد ساختار نزولی باطل است — PLAY-2' },
  },
} satisfies Words<typeof en>

export default fa
