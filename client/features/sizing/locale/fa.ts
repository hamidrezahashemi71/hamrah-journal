import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §43 — **APPROVED by the owner, 2026-10-11** (5L-B's dialog), around the words he ruled before
 * it: «پیرامید», «پله» (since §69, 2026-10-18 — «لِگ» before; his ruling: one word everywhere), «افزایش حجم». `costUnknown`
 * is §44's, approved 2026-10-11. From approved sections: «سقف ریسک روزانه», «ریسک مصرف‌شده», «باقی‌مانده», «حفظ سود»,
 * «معاملهٔ تازه باز نکنید» (§42), «سربه‌سر» (§14). Figures stay Latin. The panel's own words («حجم ورود بعدی» and the rest)
 * left with it (UX-10A item 4, D-1015, §129).
 */
const words: Words<typeof en> = {
  allowed: (risk: string): ReactNode => sentence('ریسک مجاز ', ltr(risk)),
  lots: (lots: string, risk: string): ReactNode => sentence(ltr(lots), ' لات — ریسک ', ltr(risk)),
  blocked: {
    'no-budget': 'برای این حساب سقف ریسک روزانه گذاشته نشده، پس چیزی برای محاسبهٔ حجم نیست.',
    'risk-unknown': 'ریسک مصرف‌شدهٔ امروز نامشخص است، پس باقی‌مانده هم نامشخص است.',
    'budget-exhausted': 'معاملهٔ تازه باز نکنید: سقف ریسک روزانه پر شده است.',
    'earlier-leg': 'افزایش حجم نکنید: یک پلهٔ قبلیِ این پیرامید هنوز سربه‌سر نشده است.',
    'profit-lock': 'معاملهٔ تازه باز نکنید: حفظ سود فعال است.',
    'pyramid-unknown': 'از معامله‌های خوانده‌شده معلوم نیست معاملهٔ بازِ این سمت پلهٔ کدام پیرامید است.',
    'allowed-unknown': 'یک پلهٔ قبلیِ این پیرامید ثبت نشده، پس ریسک پلهٔ بعدی معلوم نیست.',
    'open-risk-full': 'افزودن با حد ریسک باز ممکن نیست',
    // §80 — PROPOSED (PROP-2).
    'daily-dd-full': 'ورود با سقف افت روزانهٔ پراپ ممکن نیست',
    'total-dd-full': 'ورود با سقف افت کل پراپ ممکن نیست',
  },
  // §178 — APPROVED 2026-12-17 22:35 (RISK-FRAME-1 session 2's rider): the symbol's own day cap used up, named.
  symbolCapFull: (symbol: string): ReactNode => sentence('سقف ضرر روزانهٔ ', ltr(symbol), ' پر شده است'),
  // §80 — PROPOSED (PROP-2): the cap that binds, named.
  capName: { 'open-risk': 'حد ریسک باز', 'daily-dd': 'افت روزانهٔ پراپ', 'total-dd': 'افت کل پراپ', survival: 'سقف ریسک بقا' },
  bindingCap: (name: string, room: string): ReactNode => sentence('سقف حاکم: ', name, ' — ', ltr(room), ' جا'),
  bindingCapLots: (name: string, room: string, lots: string): ReactNode => sentence('سقف حاکم: ', name, ' — ', ltr(room), ' جا — حداکثر ', ltr(lots), ' لات'),
  capUnknown: (names: string): ReactNode => sentence('سقف ', names, ' نامعلوم — حجم با آن محدود نشد.'),
  openRiskCap: (room: string): ReactNode => sentence('حد ریسک باز: ', ltr(room), ' جا'),
  openRiskCapLots: (room: string, lots: string): ReactNode => sentence('حد ریسک باز: ', ltr(room), ' جا — حداکثر ', ltr(lots), ' لات'),
  costUnknown: 'کمیسیون این نماد هنوز معلوم نیست، پس کمیسیون در این حجم حساب نشده است.',
  notRead: 'معامله‌های امروز خوانده نشد، پس الان حجمی محاسبه نمی‌شود.',
  // §81 — PROPOSED: «تاچ اول»'s warning is his own text.
  gates: {
    firstTouch: (text: string): string => `⚠ ${text}`,
  },
}

export default words
