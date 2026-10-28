import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §43 — **APPROVED by the owner, 2026-10-11** (5L-B's dialog), around the words he ruled before
 * it: «حجم ورود بعدی» (the panel's heading), «پیرامید», «پله» (since §69, 2026-10-18 — «لِگ» before; his ruling: one word everywhere), «افزایش حجم». His one change here: the stops «نگه می‌دارند»
 * the profit lock, as the lock's own line says. `costUnknown` is §44's, approved 2026-10-11. From approved sections: «سقف ریسک روزانه», «ریسک مصرف‌شده»,
 * «باقی‌مانده», «حفظ سود», «معاملهٔ تازه باز نکنید» (§42), «حد ضرر», «سربه‌سر» (§14), «ژورنال», «نماد». Figures stay Latin.
 */
const words: Words<typeof en> = {
  title: 'حجم ورود بعدی',
  note: 'فقط یک ماشین‌حساب است: هیچ سفارشی نمی‌گذارد و چیزی ذخیره نمی‌کند.',
  leg: (leg: string): ReactNode => sentence('پلهٔ ', ltr(leg)),
  allowed: (risk: string): ReactNode => sentence('ریسک مجاز ', ltr(risk)),
  lots: (lots: string, risk: string): ReactNode => sentence(ltr(lots), ' لات — ریسک ', ltr(risk)),
  q: (q: string): ReactNode => sentence(ltr(`q ${q}`)),
  rr: (rr: string): ReactNode => sentence(ltr(`R:R ${rr}`)),
  rrBelow: (minimum: string): ReactNode => sentence('کمتر از حداقلِ شما (', ltr(minimum), ').'),
  rrBelowFixedPlan: (minimum: string): ReactNode => sentence('کمتر از حداقلِ شما (', ltr(minimum), ') — این ستاپ برنامهٔ خروج خودش را دارد.'),
  rrMin: (minimum: string, source: 'setup' | 'account'): ReactNode => sentence('حداقل ', ltr(minimum), source === 'setup' ? ' (ستاپ)' : ' (حساب)'),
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
  openRiskCap: (room: string): ReactNode => sentence('حد ریسک باز: ', ltr(room), ' جا'),
  openRiskCapLots: (room: string, lots: string): ReactNode => sentence('حد ریسک باز: ', ltr(room), ' جا — حداکثر ', ltr(lots), ' لات'),
  // §80 — PROPOSED (PROP-2): the cap that binds, named.
  capName: { 'open-risk': 'حد ریسک باز', 'daily-dd': 'افت روزانهٔ پراپ', 'total-dd': 'افت کل پراپ', survival: 'سقف ریسک بقا' },
  bindingCap: (name: string, room: string): ReactNode => sentence('سقف حاکم: ', name, ' — ', ltr(room), ' جا'),
  bindingCapLots: (name: string, room: string, lots: string): ReactNode => sentence('سقف حاکم: ', name, ' — ', ltr(room), ' جا — حداکثر ', ltr(lots), ' لات'),
  capUnknown: (names: string): ReactNode => sentence('سقف ', names, ' نامعلوم — حجم با آن محدود نشد.'),
  maxAdds: (max: string): ReactNode => sentence('افزایش حجم نکنید: این پیرامید هر ', ltr(max), ' افزایش حجمِ خود را دارد.'),
  waiting: 'برای محاسبهٔ حجم، قیمت ورود و حد ضرر را وارد کنید.',
  // §52 — RULED 2026-10-12 (applied in UX-5): «مشخصات» / «ثبت مشخصات», `carriedOver` and the next step in `noInstruments`
  // are his words; the rest are reworded to match and still PROPOSED. This line and the five below it. `noInstrument` and `unreadable` were §43's, approved, and changed.
  noInstrument: 'این حساب مشخصات این نماد را ثبت نکرده، پس حجمی محاسبه نمی‌شود.',
  noInstruments: 'این حساب هنوز مشخصات هیچ نمادی را ثبت نکرده، پس حجمی محاسبه نمی‌شود. در صفحهٔ متاتریدر، از «ثبت مشخصات»، مشخصات این نماد را ثبت کنید.',
  stopSide: 'حد ضرر باید در سمت ضررِ قیمت ورود باشد.',
  tooSmall: 'با این فاصلهٔ حد ضرر ممکن نیست: حجم از حداقل حجم کمتر می‌شود.',
  costUnknown: 'کمیسیون این نماد هنوز معلوم نیست، پس کمیسیون در این حجم حساب نشده است.',
  unreadable: (example: string): string => `قیمت را مثل ${example} وارد کنید.`,
  source: {
    account: (name: string): ReactNode => sentence('مشخصاتِ «', name, '»'),
    carriedOver: 'مشخصات قدیمی ژورنال',
    contract: (value: string): ReactNode => sentence('اندازهٔ قرارداد ', ltr(value), ' برای هر واحد حرکت قیمت، هر لات'),
    step: (lots: string): ReactNode => sentence('گام لات ', ltr(lots)),
    min: (lots: string): ReactNode => sentence('کوچک‌ترین لات ', ltr(lots)),
    max: (lots: string): ReactNode => sentence('بزرگ‌ترین لات ', ltr(lots)),
  },
  aboveMax: (lots: string, max: string): ReactNode =>
    sentence(ltr(lots), ' لات از بزرگ‌ترین حجمی که این بروکر در یک سفارش می‌پذیرد (', ltr(max), ' لات) بیشتر است.'),
  notRead: 'معامله‌های امروز خوانده نشد، پس الان حجمی محاسبه نمی‌شود.',
  securing: 'حد ضررهایی که حفظ سود را نگه می‌دارند:',
  securingStop: (symbol: string, ticket: string, price: string): ReactNode => sentence(ltr(symbol), ' ', ltr(ticket), ' ← ', ltr(price)),
  securingUnknown: 'حد ضرری که حفظ سود را نگه دارد معلوم نیست: آنچه حد ضررها الان نگه می‌دارند نامشخص است.',
  // §81 — «روز تمام شده» and «بعد از ستاپ از دست‌رفته — حس جبران؟» are the owner's brief (GREEN-3); the rest PROPOSED.
  gates: {
    dayEnded: '✖ روز تمام شده',
    missedUrge: '⚠ بعد از ستاپ از دست‌رفته — حس جبران؟',
    firstTouch: (text: string): string => `⚠ ${text}`,
  },
}

export default words
