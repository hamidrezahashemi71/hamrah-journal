import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'
import sign from './sign-fa.ts'

/**
 * `FARSI_COPY_REVIEW.md` §69 — **PROPOSED, awaiting the owner's ruling** (FIELD-1B). His own words from the brief and
 * the plan dialog: «قیمت لحظه‌ای», «توقف», «قدیمی», «سود/زیان لحظه‌ای», «فاصله تا سربه‌سر», «قفل‌شده با حد ضرر فعلی»,
 * «حد ضرر ندارد», «افزودن بعدی», «فاصلهٔ حد ضرر», «همهٔ پله‌های قبلی سربه‌سر هستند», «پلهٔ N هنوز سربه‌سر نیست»,
 * «حداکثر افزودن انجام شده», «افزودن با این فاصله ممکن نیست», «فقط امروز و با نگهبان روشن», «پلن». The rest proposed.
 * From approved sections: «متاتریدر», «پوزیشن» (§55), «سربه‌سر» (§14), «کمیسیون» (§44), «پیش» (§58). Figures stay Latin.
 */
const words: Words<typeof en> = {
  start: 'قیمت لحظه‌ای',
  stop: 'توقف',
  startHint: 'تا این کارت باز است، قیمت از متاتریدر خوانده می‌شود. چیزی ذخیره نمی‌شود.',
  // The age holds its unit in words («12 ثانیه»), so it is Farsi text with Latin digits — never an LTR run.
  quote: (bid: string, ask: string, age: string): ReactNode => sentence(ltr(`Bid ${bid}`), ' · ', ltr(`Ask ${ask}`), ' (', age, ' پیش)'),
  stale: 'قدیمی',
  unreachable: 'به متاتریدر دسترسی نیست.',
  unavailable: 'متاتریدر الان رقم زنده‌ای برای این پوزیشن نمی‌دهد.',
  closed: 'این پوزیشن در متاتریدر بسته شده است.',
  mismatch: 'پوزیشنی که متاتریدر با این شماره دارد، نماد یا جهتش با این کارت یکی نیست.',
  pnl: 'سود/زیان لحظه‌ای',
  toBreakEven: 'فاصله تا سربه‌سر',
  breakEvenAt: (price: string): ReactNode => sentence('(سربه‌سر ', ltr(price), ')'),
  locked: 'قفل‌شده با حد ضرر فعلی',
  noStop: 'حد ضرر ندارد',
  costUnknown: 'کمیسیون این معامله معلوم نیست، پس در این ارقام حساب نشده است.',
  next: {
    title: 'افزودن بعدی',
    distance: 'فاصلهٔ حد ضرر',
    allBreakEven: 'همهٔ پله‌های قبلی سربه‌سر هستند.',
    legNotYet: (leg: string): ReactNode => sentence('پلهٔ ', ltr(leg), ' هنوز سربه‌سر نیست.'),
    someNotYet: 'یک پلهٔ قبلی هنوز سربه‌سر نیست.',
    maxAdds: 'حداکثر افزودن انجام شده.',
    belowMin: 'افزودن با این فاصله ممکن نیست.',
    todayOnly: 'فقط امروز و با نگهبان روشن.',
    plan: 'پلن',
    planHint: 'یک پلن با همین ارقام باز می‌کند. تا ذخیره نکنید چیزی ثبت نمی‌شود.',
  },
  settings: {
    title: 'قیمت لحظه‌ای',
    note: 'هر چند وقت یک بار کارت معاملهٔ باز، پس از زدن «قیمت لحظه‌ای»، قیمت را از متاتریدر بخواند. فقط برای همین مرورگر.',
    every: 'هر',
    choices: { 30000: '30 ثانیه', 60000: '1 دقیقه', 120000: '2 دقیقه', 300000: '5 دقیقه' },
  },
  sign,
}

export default words
