import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §177 rows 1–6 — **APPROVED by the owner, 2026-12-17 03:40**, as the plan's §7 proposed them; the two
 * labels carry the settings' own «(%)» (§7's convention: the build copies their sign). Row 6a (`invalid`) — **APPROVED 2026-12-17 22:35**. The
 * load error is the Settings blocks' own, approved (§150).
 */
const fa: Words<typeof en> = {
  title: 'ریسک هر نماد',
  perTrade: 'ریسک هر معامله (%)',
  dayCap: 'سقف ضرر روزانه (%)',
  hint: 'خالی یعنی سقف حساب. تا حد ضرر سنجیده می‌شود، مثل ٪ ریسک پلن. فرم پلن از آن شروع می‌کند؛ R4 و ارسال با آن می‌سنجند؛ سقف روزانه ارسال تازه روی این نماد را می‌بندد.',
  aboveAccount: (cap: string): ReactNode => sentence('بیشتر از سقف حساب (', ltr(cap), ') — سقف حساب اجرا می‌شود'),
  aboveCap: 'ریسک هر معامله از سقف روزانه بیشتر است',
  invalid: 'درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 1.00 — یا خالی بگذارید.',
  loadError: 'این تنظیمات خوانده نشد.',
}

export default fa
