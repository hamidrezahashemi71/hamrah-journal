/**
 * **«بعد از ستاپ از دست‌رفته — حس جبران؟»** (GREEN-3 B, JOURNAL_REVIEW §5 G5(b), D-685). Pure: read by the today route
 * the sizing panel's gate row comes from, so the window is one rule wherever it is asked.
 *
 * **Open for `minutes` after a plan is marked missed — half-open: from the instant he pressed «از دست رفت», up to but
 * not including `minutes` later.** At 59 minutes it asks; at 60 it has stopped. Zero minutes is his switch off. A mark
 * in the future (a clock moved back) is not open: the window is measured from a press that has happened.
 */
export function missedUrgeOpen(lastMissedAt: string | null, now: Date, minutes: number): boolean {
  if (lastMissedAt === null || minutes === 0) return false
  const since = now.getTime() - Date.parse(lastMissedAt)
  return since >= 0 && since < minutes * 60_000
}
