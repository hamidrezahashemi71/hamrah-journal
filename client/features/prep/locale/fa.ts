import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §115 — PROPOSED, for the owner's ruling (PREP-1). «اختلاف محاسبه…» is the spec's own sentence, his words. */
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
  done: 'پرپ انجام شد: بله',
  notDone: (missing: string): string => `پرپ انجام شد: هنوز نه — ${missing}`,
  missing: { CONFIRM: '«تأیید پرپ» زده نشد', CONTEXT: 'ساختار روز تعیین نشد', PLANS: 'هیچ #plan ی نوشته نشد' },
  saved: 'پرپ تأیید شد.',
  failed: 'ذخیره نشد — دوباره امتحان کنید.',
  plan: {
    level: (name: string, price: string, touches: string): string => `${name} ${price} ×${touches} — پرپ خودکار 09:30`,
    PLAY_1: {
      entry: 'ورود: لیمیت روی لبهٔ کندل Key — بعد از تریگر',
      stop: (atr1: string): string => `استاپ: کندل قبل از Signal ∓ 1.0×ATR1 (ATR1 ${atr1})`,
      target: 'تارگت: 2R از E1',
    },
    PLAY_2: {
      entry: 'ورود: تاچ دوم + کندل برگشتی — بعد از تریگر',
      stop: (atr5: string): string => `استاپ: آن‌سوی لبه + 1.0×ATR5 (ATR5 ${atr5})`,
      target: 'تارگت: لبهٔ مقابل (PLAY-2)',
    },
    structural: (price: string): string => `تارگت ساختاری: MM ${price}`,
  },
} satisfies Words<typeof en>

export default fa
