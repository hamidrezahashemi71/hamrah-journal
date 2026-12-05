import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §125 — APPROVED by the owner, 2026-11-20 (PLAYS-1B item 1). «پلی» and «بدون پلی» are his (PLAY-1A's
 * brief); a plan's states are the day review's line («پر شد · گرفته نشد · پر نشد · باز»), UX-8 A6's chip («کنار گذاشته
 * شد», §121) and his «از دست رفت».
 */
const fa = {
  title: 'تکمیل داده‌ها',
  remaining: (n: number): string => `بدون پلی: ${String(n)} مانده`,
  hint: 'برای هر کدام یک انتخاب. پلی‌ای که گذاشته‌اید هرگز عوض نمی‌شود؛ پلنِ یک معامله اگر پلی نداشته باشد، همان را می‌گیرد.',
  empty: 'همهٔ معامله‌ها و پلن‌های این بازه پلی دارند.',
  state: {
    OPEN: 'باز',
    CLOSED: 'بسته شد',
    FILLED: 'پر شد',
    NOT_TAKEN: 'گرفته نشد',
    NOT_FILLED: 'پر نشد',
    WITHDRAWN: 'کنار گذاشته شد',
    MISSED: 'از دست رفت',
    // UX-11A1 (0077), §135 APPROVED 2026-11-20 — a plan's «بسته شد» said whole, beside a trade's own «بسته شد».
    EXPIRED: 'منقضی شد',
    LAPSED: 'خودش بسته شد',
    STRUCTURAL: 'با لغو ساختاری بسته شد', // PLAN-CANCEL-1A (0079), §138, APPROVED 2026-11-20
  },
  kept: 'این کارت پلی دارد — همان ماند',
  loadError: (why: string): string => `کارت‌ها خوانده نشد: ${why}`,
  accountsError: (why: string): string => `حساب‌ها خوانده نشد: ${why}`,
  /** §126, APPROVED 2026-11-20 (Q1 «R نامعلوم», Q3 the shorter cause, Q4 the hint's last sentence dropped) — «ریسک بعداً وارد شد» and the three causes are the queue block's; «برگرداندن» the trigger strip's (§121). */
  noR: {
    count: (n: number, typed: number): string => `R نامعلوم: ${String(n)}${typed > 0 ? ` · ریسک بعداً واردشده: ${String(typed)}` : ''}`,
    hint: 'معاملهٔ بسته‌ای که استاپی برای سنجیدن R ندارد. می‌توانید ریسکش را یک بار به پول وارد کنید — 15 ثانیه برای برگرداندن، بعد قطعی است.',
    empty: 'همهٔ معامله‌های بستهٔ این بازه R از استاپ دارند.',
    cause: {
      NO_STOP: 'بدون استاپ',
      STOP_LATER_UNSEEN: 'استاپ دیرتر — زمانش نامعلوم',
      RISK_UNKNOWN: 'ریسک نامعلوم',
    },
    label: (currency: string): string => `ریسک (${currency})`,
    preview: (r: string): string => `= ${r}`,
    invalid: 'مبلغی بیشتر از 0، حداکثر دو رقم اعشار',
    save: 'ثبت',
    strip: (money: string, seconds: number): ReactNode => sentence('ریسک ', ltr(money), ` ثبت شد · ${String(seconds)} ثانیه`),
    undo: 'برگرداندن',
    dismiss: 'بستن',
    typed: (money: string, r: string, time: string): ReactNode => sentence('ریسک بعداً وارد شد: ', ltr(money), ' · ', ltr(r), ' · ', ltr(time)),
    untyped: 'ریسک برگردانده شد',
    failed: (why: string): string => `ثبت نشد: ${why}`,
    undoFailed: (why: string): string => `برگردانده نشد: ${why}`,
  },
} satisfies Words<typeof en>

export default fa
