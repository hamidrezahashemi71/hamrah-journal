import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type prop from './prop-en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §77 — **APPROVED by the owner, 2026-10-20** (PROP-1's plan dialog: "§77 wording as proposed").
 * His words: «قوانین پراپ», «ریسک باز», «ضرر شناور», the strip's «ریسک باز 1.2 % از 2 % · شناور −0.4 % از 2 %». Figures
 * Latin and isolated; a percentage with a space before its sign, as he wrote it.
 */
const words: Words<typeof prop> = {
  R27: {
    warn: (pct: string, limit: string, tickets: string): ReactNode =>
      sentence('ریسک باز به 80 % حد رسید: ', ltr(`${pct} %`), ' از ', ltr(`${limit} %`), ' — پوزیشن‌ها ', ltr(tickets)),
    breach: (pct: string, limit: string, tickets: string): ReactNode =>
      sentence('ریسک باز از حد گذشت: ', ltr(`${pct} %`), ' از ', ltr(`${limit} %`), ' — پوزیشن‌ها ', ltr(tickets)),
    ok: (pct: string, limit: string): ReactNode => sentence('ریسک باز به زیر 75 % حد برگشت: ', ltr(`${pct} %`), ' از ', ltr(`${limit} %`)),
    unknown: (tickets: string): ReactNode => sentence('ریسک باز نامعلوم — پوزیشن بدون حد ضرر: ', ltr(tickets)),
    unknownOther: (reason: ReactNode): ReactNode => sentence('ریسک باز نامعلوم: ', reason),
  },
  R28: {
    warn: (pct: string, limit: string, tickets: string): ReactNode =>
      sentence('ضرر شناور به 80 % حد رسید: ', ltr(`−${pct} %`), ' از ', ltr(`${limit} %`), ' — پوزیشن‌ها ', ltr(tickets)),
    breach: (pct: string, limit: string, tickets: string): ReactNode =>
      sentence('ضرر شناور از حد گذشت: ', ltr(`−${pct} %`), ' از ', ltr(`${limit} %`), ' — پوزیشن‌ها ', ltr(tickets)),
    ok: (pct: string, limit: string): ReactNode => sentence('ضرر شناور به زیر 75 % حد برگشت: ', ltr(`−${pct} %`), ' از ', ltr(`${limit} %`)),
  },
  dayStart: 'امروز: قوانین پراپ.',
  dayLimits: (parts: ReactNode, basis: string): ReactNode => sentence(parts, ' (', basis, ').'),
  // GUARD-BOX-1 C1 (D-1139): each limit its own isolate — bare, its % stood on the number's left.
  openRiskLimit: (limit: string): ReactNode => sentence('حد ریسک باز ', ltr(`${limit} %`)),
  floatingLimit: (limit: string): ReactNode => sentence('حد ضرر شناور ', ltr(`${limit} %`)),
  basis: { balance_sod: 'از بالانس شروع روز', equity_now: 'از اکوئیتی' },
  strip: {
    openRisk: (pct: string, limit: string): ReactNode => sentence('ریسک باز ', ltr(`${pct} %`), ' از ', ltr(`${limit} %`)),
    openRiskUnknown: 'ریسک باز نامعلوم',
    floating: (signedPct: string, limit: string): ReactNode => sentence('شناور ', ltr(`${signedPct} %`), ' از ', ltr(`${limit} %`)),
    floatingHint: 'شناور = اکوئیتی − بالانس: سواپ باز در آن هست، کمیسیون بستن نیست.',
  },
  settings: {
    title: 'قوانین پراپ',
    intro: 'حدهای خود شرکت پراپ. خانهٔ خالی یعنی آن قانون غیرفعال است.',
    openRisk: 'حداکثر ریسک باز (%)',
    openRiskHint: 'ریسک باز تا حد ضررها، با کمیسیون بستن — هشدار در 80 % حد و بالای حد.',
    floating: 'حداکثر ضرر شناور (%)',
    floatingHint: 'اکوئیتی پایین‌تر از بالانس — هشدار در 80 % حد و بالای حد. سود شناور هیچ‌وقت حساب نمی‌شود.',
    error: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 2.00 — یا خالی بگذارید تا این قانون غیرفعال شود.',
    basis: 'مبنا',
    basisOptions: { balance_sod: 'بالانس شروع روز', equity_now: 'اکوئیتی فعلی' },
  },
}

export default words
