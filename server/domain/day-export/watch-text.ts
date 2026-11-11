import type { DayWatchView } from '../../../shared/watch/view.ts'

/**
 * **day.md's `## Watch` — was the journal watching this day** (WATCH-1, D-955). Pure, English only (FARSI_COPY_REVIEW
 * §117 approved his four words for the screen; nothing else).
 *
 * Written on every market day from the account's first watched one — none on a weekend, before that day, or for an
 * account SIG-A's pass never watched. Said "when this file was written": today's export is written again at each save,
 * so a morning's file says how far the day had come. The point of the section is its last line on a missed day — a
 * reader must not take "no signal" for a quiet market when nothing was looking.
 *
 *   ## Watch (SIG-A shadow pass)
 *
 *   When this file was written, the journal had watched this day: full.
 *
 *   - MetaTrader read by the pass: 09:30–15:13 broker time (its window is 09:30–15:13).
 *   - The 09:30 context proposal: present.
 *   - Detector minutes covered: 282 of 282 (10:32–15:13 broker time).
 *   - Broker clock readings: 1 — taken on a deals read, not each minute, so 0 does not mean the journal was off.
 */
const VERDICT = { FULL: 'full', PARTIAL: 'partial', NONE: 'none' } as const

export function watchSection(watch: DayWatchView | null | undefined): string[] {
  if (watch === null || watch === undefined || watch.state === 'OPEN') return []
  const reads = watch.from === null || watch.to === null ? 'none in its window, 09:30–15:13 broker time' : `${watch.from}–${watch.to} broker time (its window is 09:30–15:13)`
  return [
    '## Watch (SIG-A shadow pass)',
    '',
    `When this file was written, the journal had watched this day: ${VERDICT[watch.state]}.`,
    '',
    `- MetaTrader read by the pass: ${reads}.`,
    `- The 09:30 context proposal: ${watch.proposal ? 'present' : 'absent'}.`,
    `- Detector minutes covered: ${String(watch.detector_minutes)} of ${String(watch.detector_of)} (10:32–15:13 broker time).`,
    `- Broker clock readings: ${String(watch.clock_reads)} — taken on a deals read, not each minute, so 0 does not mean the journal was off.`,
    ...(watch.state === 'NONE' ? ['- No signal list exists for this day: "no signal" here means not watched, not a quiet market.'] : []),
    ...(watch.state === 'PARTIAL' ? ['- The detector did not read every minute live: this day\'s signal list may be short of what the market gave.'] : []),
    '',
  ]
}
