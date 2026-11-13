/**
 * A news day (WRAP-2 item 2, D-565) — `FARSI_COPY_REVIEW.md` §64, APPROVED; §65 (BUG-1) and §66 (BUG-2) PROPOSED. Times are his clock first, the broker's
 * beside it; the flat-or-breakeven time is the existing rule, 15 minutes before, said as advice.
 */
import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

const en = {
  /** The badge beside the date and on the day's tab: «خبر», «خبر ×2» when more than one. */
  badge: (count: number): string => (count > 1 ? `News ×${String(count)}` : 'News'),
  /** The badge's tooltip, one line per release. */
  tooltip: (local: string, name: string, currency: string, broker: string): string => `${local} ${name} (${currency}) — ${broker} broker time`,
  /** The strip under the balance tile, on a news day only. */
  plan: 'News plan',
  planLine: (name: string, clocks: string, flatBy: string): string => `${name} · ${clocks} · ${flatBy} flat or breakeven`,
  /** The line's clocks (WRAP-3-LIVE item 2, §87): the broker's, his own beside it unless he turned it off, the countdown. */
  brokerClock: (hhmm: string): string => `${hhmm} broker`,
  localClock: (hhmm: string, zone: string): string => `${hhmm} ${zone}`,
  inMinutes: (minutes: number): string => `in ${String(minutes)} min`,
  inWindow: 'in the window',
  /** The strip's toggle, collapsed or open (BUG-1, §65): the releases besides the next one. */
  more: (count: number): string => `and ${String(count)} more`,
  /** One minute's releases on one line, once the strip is open (BUG-1, §65) — each name after its mark (GREEN-4, §122). */
  planGroup: (local: string, names: readonly ReactNode[]): ReactNode => sentence(`${local} · `, ...names.flatMap((name, at) => (at === 0 ? [name] : [', ', name]))),
  /** A release's mark, said to a screen reader; and the legend in the (i) beside «News plan» (UX-8 A7, GREEN-4, §122). */
  importance: { HIGH: 'High impact', MEDIUM: 'Medium impact' },
  legend: '● High impact: the ±15-minute window and the alerts are for these · ○ Medium impact: shown here only — it blocks, grades and warns of nothing',
  /** The strip's one muted line on a day with no release (BUG-2, §66). */
  quiet: 'No major news today',
  /** …and on a day the calendar cannot answer for (BUG-2, §66). */
  unknown: 'News calendar unavailable',
  /** The size's news row before the ±30-minute window opens (item 2d). */
  later: (local: string): string => `News today at ${local} — weight 1.00 for now`,
}

export default en
