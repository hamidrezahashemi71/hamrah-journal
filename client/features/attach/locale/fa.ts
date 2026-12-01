import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type en from './en.ts'

/** §110, APPROVED 2026-11-03; «بالا» → «قدیمی‌تر» / «مادر» in §129 (UX-10A item 2), PROPOSED. «بازگردانی» and «بستن» are the deletion strip's own words (§17, §21); a count of seconds is isolated, as there. */
const words: typeof en = {
  menuTitle: 'زیر کارتی قدیمی‌تر',
  menuNone: 'کارتی قدیمی‌تر برای قرار گرفتن زیرش نیست',
  // UX-11 item 4 (§137, PROPOSED): newest first, «11:55 · پلن · P-NKA0D» — the time and the reference Latin, isolated.
  option: (time: string, kind: string, ref: string | null): ReactNode =>
    ref === null ? sentence(ltr(time), ' · ', kind) : sentence(ltr(time), ' · ', kind, ' · ', ltr(ref)),
  // UX-12 item 7 (§154, APPROVED).
  under: (kind: string): string => `${kind} زیر این کارت`,
  underMenu: 'ساختن کارتی زیر این کارت',
  detach: 'جدا کردن از کارت مادر',
  attached: 'زیر کارت قدیمی‌تر قرار گرفت',
  detached: (seconds: number): ReactNode => sentence('جدا شد · ', ltr(String(seconds)), ' ثانیه'),
  undo: 'بازگردانی',
  dismiss: 'بستن',
  saveError: 'ذخیره نشد',
  refused: {
    SELF: 'کارت زیر خودش قرار نمی‌گیرد.',
    PLACED_BY_LINK: 'کارت حین معامله زیر معاملهٔ خودش می‌ماند.',
    DELETED: 'آن کارت در سطل است.',
    OTHER_ACCOUNT: 'فقط زیر کارتی از همین حساب.',
    OTHER_DAY: 'فقط زیر کارتی از همین روز.',
    NOT_ABOVE: 'فقط روی کارتی قدیمی‌تر از آن.',
    CYCLE: 'آن کارت خودش زیر این کارت است.',
    LINK_ELSEWHERE: 'این معامله از قبل به پلن دیگری وصل است.',
    LINK_NOT_HIS: 'این پیوند را همگام‌سازی می‌گذارد، نه کشیدن.',
  },
}

export default words
