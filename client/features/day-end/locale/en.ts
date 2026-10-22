import type { DayEndReason } from '../../../../shared/schemas/day-end.ts'

/** «پایان روز» (GREEN-3 D, JOURNAL_REVIEW §1 rule 4) — `FARSI_COPY_REVIEW.md` §81. */
const en = {
  /** The strip's button, on a day not yet ended. */
  end: 'End the day',
  title: 'End the day',
  intro: 'Ending the day is a decision, not something that happens. Why?',
  reason: 'Why',
  reasons: {
    TWO_TRADES: 'Two trades',
    MOOD_GATE: 'Mood rule',
    TIME: 'Time',
    MISSED_URGE: 'Urge after a missed setup',
    BUDGET: 'Budget',
    MANUAL: 'My decision',
  } satisfies Record<DayEndReason, string>,
  note: 'One line (optional)',
  save: 'End the day',
  /** On the strip once ended: why — and «Undo», today's only. */
  ended: (reason: string): string => `Day ended — ${reason}`,
  undo: 'Undo',
  /** The review's line (GREEN-3 D): how the day ended. */
  review: (reason: string, time: string): string => `Day ended by him at ${time} — ${reason}`,
  notEnded: 'Not ended with «پایان روز»',
}

export default en
