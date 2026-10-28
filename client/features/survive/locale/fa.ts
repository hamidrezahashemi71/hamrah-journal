import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §89 — **PROPOSED, for the owner's ruling** (SURVIVE-1). His own words, verbatim from his brief
 * of 2026-10-27: «فردا معامله می‌کنم؟», «بله», «در خطر: <limit> به <x %> می‌رسد», «نه: <limit> نقض می‌شود», «نامشخص»,
 * «نقض = پایان حساب، بدون شانس دوم», «ریسک بقا 0.73 % (بدترین افت 11R × 1.5 در 12 %)», «ستاپ خارج از فهرست این حساب»,
 * the six findings' titles and «قوانین: سازگار / N ناسازگاری». The rest follows §77's and §80's pattern. Figures Latin
 * and isolated; a percentage with a space before its sign.
 */
const pct = (value: string): ReactNode => ltr(`${value} %`)

const words: Words<typeof en> = {
  tomorrow: {
    question: 'فردا معامله می‌کنم؟',
    yes: 'بله',
    atRisk: (limit: string, value: string): ReactNode => sentence('در خطر: ', limit, ' به ', pct(value), ' می‌رسد'),
    no: (limit: string): ReactNode => sentence('نه: ', limit, ' نقض می‌شود'),
    unknown: {
      'no-stop': 'نامشخص — پوزیشنی بدون حد ضرر',
      unpriced: 'نامشخص — نمادی که ژورنال قیمتش را نمی‌داند',
      'exit-cost': 'نامشخص — هزینهٔ بستن پوزیشن معلوم نیست',
      basis: 'نامشخص — اکوئیتی شروع روز خوانده نشد',
      room: 'نامشخص — جای باقی‌ماندهٔ سقف پراپ سنجیده نشد',
    },
    limit: { 'own-daily': 'حد ضرر روزانهٔ خودت', 'prop-daily': 'افت روزانهٔ پراپ', 'prop-total': 'افت کل پراپ' },
    lastChance: 'نقض = پایان حساب، بدون شانس دوم',
    hint: 'اگر همین حالا همهٔ حد ضررهای باز بخورد: حد روزانهٔ خودت، و دو سقف پراپ. فقط هشدار می‌دهد.',
  },
  rules: {
    title: 'سازگاری قوانین',
    intro: 'قوانین خودت در برابر قوانین پراپ، فقط از همین تنظیمات. فقط هشدار می‌دهد: چیزی مسدود یا اصلاح نمی‌شود.',
    clean: 'قوانین خودت و پراپ با هم سازگارند.',
    strip: (n: string): string => `قوانین: ${n} ناسازگاری`,
    stripHint: 'تنظیمات ← حساب: قوانین خودت در برابر قوانین پراپ.',
    finding: {
      a: 'قوانین پراپ ناقص — R30/R31 ساکت‌اند',
      'b-loss': 'سقف ضرر روزانهٔ خودت از سقف پراپ تنگ‌تر نیست',
      'b-budget': 'بودجهٔ ریسک روزانهٔ خودت از سقف پراپ تنگ‌تر نیست',
      c: 'ریسک هر معامله بالاتر از ریسک بقا',
      d: 'پیرامید کامل از ریسک شناور پراپ رد می‌شود',
      e: 'پایان روز بروکر خالی — پوزیشن شبانه و مبنای افت روزانه نامشخص',
      f: 'افت کل پراپ شناور است و نصف‌شدن خودت از سقف بالانس — مبناها فرق دارند',
    },
    pair: (ours: string, theirs: string): ReactNode => sentence('خودت ', pct(ours), ' · پراپ ', pct(theirs)),
    missing: (fields: string): string => `خالی: ${fields}`,
    field: {
      prop_daily_dd_max_bp: 'افت روزانه', prop_total_dd_max_bp: 'افت کل', prop_target_bp: 'هدف سود',
      prop_min_trading_days: 'حداقل روزهای معاملاتی', prop_total_dd_mode: 'مبنای افت کل', daily_loss_max_bp: 'حد ضرر روزانه',
      budget_bp: 'بودجهٔ ریسک روزانه', risk_pct_max_bp: 'ریسک هر معامله', max_adds: 'تعداد افزودن پیرامید', rollover_minute: 'پایان روز بروکر',
    },
    fix: 'اصلاح',
    inAccountEditor: (field: string): string => `${field} — در ویرایش حساب`,
    info: 'توضیح',
  },
  survival: {
    capName: 'سقف ریسک بقا',
    label: (value: string, dd: string, safety: string, total: string): ReactNode =>
      sentence('ریسک بقا ', pct(value), ' (بدترین افت ', ltr(`${dd}R × ${safety}`), ' در ', pct(total), ')'),
    live: (value: string): string => `ریسک بقا ${value} %`,
    off: 'ریسک بقا: خاموش، تا وقتی بدترین افت و افت کل هر دو وارد شوند.',
    above: (value: string): string => `بالاتر از ریسک بقا ${value} % — تنظیمات ← حساب.`,
  },
  settings: {
    worstDd: 'بدترین افت استراتژی (R)',
    worstDdHint: 'از بک‌تست خودت. خالی یعنی خاموش.',
    safety: 'ضریب اطمینان',
    safetyHint: 'بدترین افت چند برابر حساب شود (پیش‌فرض 1.5).',
    chanceAgain: 'بعد از نقض افت کل',
    chanceAgainOptions: { 0: 'شانس دوم ندارد', 1: 'شانس دوم دارد' },
    setups: 'ستاپ‌های این حساب',
    setupsHint: 'هیچ‌کدام علامت نخورده: هر ستاپی. پلن یا معامله‌ای بیرون از فهرست هشدار می‌گیرد، هرگز رد نمی‌شود.',
  },
  setupOutside: 'ستاپ خارج از فهرست این حساب',
  review: {
    tomorrow: 'فردا، هنگام ورود',
    tomorrowLine: (yes: string, atRisk: string, no: string, unknown: string, unrecorded: string): ReactNode =>
      sentence('بله ', ltr(yes), ' · در خطر ', ltr(atRisk), ' · نه ', ltr(no), ' · نامشخص ', ltr(unknown), ' · ثبت نشده ', ltr(unrecorded)),
    rules: 'قوانین',
    rulesClean: 'سازگار',
    rulesOpen: (n: string): string => `${n} ناسازگاری`,
    rulesUnread: 'خوانده نشد',
  },
  mark: (gate: 'pass' | 'warn' | 'shut'): string => ({ pass: '✓ ', warn: '⚠ ', shut: '✖ ' })[gate],
}

export default words
