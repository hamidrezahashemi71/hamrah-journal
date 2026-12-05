import type { ReactNode } from 'react'

import type { RMissingCause } from '../../../../shared/r-basis.ts'
import type { CompletionState } from '../../../../shared/schemas/completion.ts'

/** PLAYS-1B item 1 (D-996) — FARSI_COPY_REVIEW §125, APPROVED 2026-11-20. «پلی» and «بدون پلی» are his (PLAY-1A's brief). */
const en = {
  title: 'Complete the data',
  /** What remains — the rows of the range, each a card with no play. */
  remaining: (n: number): string => `With no play: ${String(n)} left`,
  hint: 'One press each. A play already set is never changed; a trade’s plan takes the same play when it has none.',
  empty: 'Every trade and plan in this range has a play.',
  /** What became of the card — in the words its card or the day’s review already uses. */
  state: {
    OPEN: 'Open',
    CLOSED: 'Closed',
    FILLED: 'Filled',
    NOT_TAKEN: 'Not taken',
    NOT_FILLED: 'Not filled',
    WITHDRAWN: 'Set aside',
    MISSED: 'Missed',
    // UX-11A1 (0077), §135 APPROVED 2026-11-20 — a plan's «بسته شد» said whole, beside a trade's own «Closed».
    EXPIRED: 'Expired',
    LAPSED: 'Closed by itself',
    STRUCTURAL: 'Voided by its structural cancel', // PLAN-CANCEL-1A (0079), §138, APPROVED 2026-11-20
  } satisfies Record<CompletionState, string>,
  /** The press answered that the card already holds a play — nothing was written over it. */
  kept: 'This card already has a play — left as it was',
  loadError: (why: string): string => `Could not read the cards: ${why}`,
  accountsError: (why: string): string => `Could not read the accounts: ${why}`,
  /** PLAYS-1C (D-1002) — FARSI_COPY_REVIEW §126, APPROVED 2026-11-20. «ریسک بعداً وارد شد» and the three causes are the queue block's. */
  noR: {
    count: (n: number, typed: number): string => `R unknown: ${String(n)}${typed > 0 ? ` · risk typed afterwards: ${String(typed)}` : ''}`,
    hint: 'A closed trade with no stop to measure its R by. You may type its risk in money, once — 15 seconds to take it back, then it is final.',
    empty: 'Every closed trade in this range has an R from its stop.',
    cause: {
      NO_STOP: 'No stop',
      STOP_LATER_UNSEEN: 'Stop set later — its moment unknown',
      RISK_UNKNOWN: 'Risk unknown',
    } satisfies Record<RMissingCause, string>,
    label: (currency: string): string => `Risk (${currency})`,
    preview: (r: string): string => `= ${r}`,
    invalid: 'An amount above 0, at most two decimals',
    save: 'Save',
    strip: (money: string, seconds: number): ReactNode => `Risk ${money} saved · ${String(seconds)} s`,
    undo: 'Undo',
    dismiss: 'Close',
    typed: (money: string, r: string, time: string): ReactNode => `Risk typed afterwards: ${money} · ${r} · ${time}`,
    untyped: 'Risk taken back',
    failed: (why: string): string => `Not saved: ${why}`,
    undoFailed: (why: string): string => `Not taken back: ${why}`,
  },
}

export default en
