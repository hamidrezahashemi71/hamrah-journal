import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/**
 * Settings → «حساب» → «ریسک هر نماد» (RISK-FRAME-1, D-1207) — `FARSI_COPY_REVIEW.md` §177 rows 1–6, **APPROVED by the owner,
 * 2026-12-17 03:40**, as the plan's §7 has them; the two labels take the settings' own percent sign, «(%)» (§7's convention).
 * Row 6a, a box that is not a percentage — **APPROVED 2026-12-17 22:35** (§7 named none; the account form's own sentence, shortened). The load
 * error is the Settings blocks' own, approved (§150). English is the source (O4).
 */
const en = {
  title: 'Risk per symbol',
  perTrade: 'Risk per trade (%)',
  dayCap: 'Daily loss cap (%)',
  hint: "Empty uses the account's limit. Measured to the stop, as a plan's risk %. The plan form starts at it; R4 and the send judge by it; the day cap stops new sends on the symbol.",
  aboveAccount: (cap: string): ReactNode => sentence("Above the account's ", ltr(cap), " — the account's applies"),
  aboveCap: 'Risk per trade is above the day cap',
  invalid: 'Enter a percentage from 0.01 to 100.00, like 1.00 — or leave it empty.',
  loadError: 'These settings could not be read.',
}

export default en
