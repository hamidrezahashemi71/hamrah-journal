import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type ceiling from './ceiling-en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §80 — **PROPOSED, for the owner's ruling** (PROP-2). His own words, verbatim from his brief of
 * 2026-10-21: «افت روزانهٔ پراپ», «افت کل پراپ», the strip's «افت روزانه 1.2 % از 5 % · افت کل 0.4 % از 12 %», «نقض»
 * and «نامعلوم». The rest follows §77's pattern. Figures Latin and isolated; a percentage with a space before its sign.
 */
const pctOf = (pct: string, limit: string): ReactNode[] => [ltr(`${pct} %`), ' از ', ltr(`${limit} %`)]

const words: Words<typeof ceiling> = {
  R30: {
    l2: (pct: string, limit: string): ReactNode => sentence('افت روزانهٔ پراپ به 60 % حد رسید: ', ...pctOf(pct, limit)),
    l3: (pct: string, limit: string): ReactNode => sentence('افت روزانهٔ پراپ به 80 % حد رسید: ', ...pctOf(pct, limit)),
    breach: (pct: string, limit: string): ReactNode => sentence('افت روزانهٔ پراپ — نقض: ', ...pctOf(pct, limit)),
    ok: (pct: string, limit: string): ReactNode => sentence('افت روزانهٔ پراپ به حالت عادی برگشت: ', ...pctOf(pct, limit)),
    unknown: 'افت روزانهٔ پراپ نامعلوم — پوزیشنی در نیمه‌شب بروکر باز بود و اکوئیتی آن لحظه خوانده نشد.',
    basis: (money: string): ReactNode => sentence('مبنای افت روزانهٔ پراپ، اکوئیتی نیمه‌شب بروکر: ', ltr(money)),
  },
  R31: {
    l2: (pct: string, limit: string): ReactNode => sentence('افت کل پراپ به 60 % حد رسید: ', ...pctOf(pct, limit)),
    l3: (pct: string, limit: string): ReactNode => sentence('افت کل پراپ به 80 % حد رسید: ', ...pctOf(pct, limit)),
    breach: (pct: string, limit: string): ReactNode => sentence('افت کل پراپ — نقض: ', ...pctOf(pct, limit)),
    ok: (pct: string, limit: string): ReactNode => sentence('افت کل پراپ به حالت عادی برگشت: ', ...pctOf(pct, limit)),
  },
  // GUARD-BOX-1 C1 (D-1139): each limit its own isolate — bare, its % stood on the number's left.
  dailyLimit: (limit: string, basis: string): ReactNode => sentence('حد افت روزانه ', ltr(`${limit} %`), ` (${basis})`),
  totalLimit: (limit: string, mode: string): ReactNode => sentence('حد افت کل ', ltr(`${limit} %`), ` (${mode})`),
  basis: { equity_sod: 'از اکوئیتی نیمه‌شب بروکر', balance_sod: 'از بالانس شروع روز' },
  mode: { static: 'از موجودی اولیه', trailing: 'از سقف بالانس' },
  strip: {
    daily: (pct: string, limit: string): ReactNode => sentence('افت روزانه ', ...pctOf(pct, limit)),
    dailyUnknown: 'افت روزانه نامعلوم',
    total: (pct: string, limit: string): ReactNode => sentence('افت کل ', ...pctOf(pct, limit)),
    hint: 'سقف‌های خود شرکت پراپ — بودجهٔ خود شما زودتر هشدار می‌دهد. روزانه: از نیمه‌شب بروکر. کل: زیر مبنای خودش.',
  },
  settings: {
    dailyDd: 'حداکثر افت روزانه (%)',
    dailyDdHint: 'اکوئیتی پایین‌تر از شروع روز — هشدار در 60 % و 80 % حد، و در 100 %.',
    dailyBasis: 'مبنای افت روزانه',
    dailyBasisOptions: { equity_sod: 'اکوئیتی نیمه‌شب بروکر', balance_sod: 'بالانس شروع روز' },
    totalDd: 'حداکثر افت کل (%)',
    totalDdHint: 'اکوئیتی پایین‌تر از مبنا — هشدار در 60 % و 80 % حد، و در 100 %.',
    totalMode: 'مبنای افت کل',
    totalModeOptions: { static: 'موجودی اولیه (ثابت)', trailing: 'سقف بالانس (شناور)' },
    phase: 'مرحلهٔ چالش',
    phaseOptions: { none: 'بدون چالش', '1': 'مرحلهٔ 1', '2': 'مرحلهٔ 2', funded: 'فاند شده' },
    target: 'هدف سود (%)',
    targetHint: 'از موجودی اولیه.',
    minDays: 'حداقل روزهای معاملاتی',
    minDaysHint: 'روزهای بروکر با دست‌کم یک پوزیشن بسته‌شده.',
    minDaysError: 'تعداد روز را به عدد صحیح از 1 تا 365 وارد کنید — یا خالی بگذارید.',
    saveError: 'ذخیره نشد — دوباره امتحان کنید.',
    loadError: 'قوانین پراپ خوانده نشد.',
  },
}

export default words
