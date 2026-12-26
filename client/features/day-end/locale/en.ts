import type { ReactNode } from 'react'

import type { DayEndReason } from '../../../../shared/schemas/day-end.ts'

/** «پایان روز» (GREEN-3 D, JOURNAL_REVIEW §1 rule 4) — `FARSI_COPY_REVIEW.md` §81; the stop's words §156 (PAUSE-1, APPROVED 2026-12-02). */
const en = {
  /** The stop's name — the square's accessible name and its tooltip, on a day not yet ended. */
  end: 'End the day',
  /** Its tooltip's second line: the square always asks (§156 row 22). */
  stopHint: 'Asks first',
  /** What ending does, said before why (PAUSE-1 §2.7, §156 rows 23–27) — the count is the server's: E-6's own set. */
  consequences: {
    orders: (n: string): string => `The journal removes its ${n} pending orders from MetaTrader within a few seconds.`,
    none: 'The journal has no pending order in MetaTrader now.',
    untouched: 'Open positions and orders you placed by hand are not touched.',
    sends: 'No plan can be sent for the rest of the trading day.',
    /** Q1 = B (his ruling of 2026-11-25 17:27): the stop is final for the day. */
    final: 'This cannot be undone today.',
    paused: 'The pause ends with it.',
  },
  /** SIZE-CEIL-1 (§187): the day stop's line on the day page, and its press — it opens the dialog, never ends the day. */
  stop: {
    reached: (losses: readonly string[]): ReactNode => `Day stop: ${String(losses.length)} losing trades (${losses.join(', ')})`,
    ask: 'End the day?',
  },
  title: 'End the day',
  intro: 'Ending the day is a decision, not something that happens. Why?',
  reason: 'Why',
  reasons: {
    TWO_TRADES: 'Two trades',
    MOOD_GATE: 'Mood rule',
    TIME: 'Time',
    MISSED_URGE: 'Urge after a missed play',
    BUDGET: 'Budget',
    MANUAL: 'My decision',
  } satisfies Record<DayEndReason, string>,
  note: 'One line (optional)',
  save: 'End the day',
  /** On the strip once ended: why. Nothing takes it back (Q1 = B). */
  ended: (reason: string): string => `Day ended — ${reason}`,
  /** The review's line (GREEN-3 D): how the day ended. */
  review: (reason: string, time: string): string => `Day ended by him at ${time} — ${reason}`,
  notEnded: 'Not ended with «پایان روز»',
}

export default en
