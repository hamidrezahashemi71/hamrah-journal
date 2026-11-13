import type { CompletionState } from '../../../../shared/schemas/completion.ts'

/** PLAYS-1B item 1 (D-996) — FARSI_COPY_REVIEW §125, PROPOSED. «پلی» and «بدون پلی» are his (PLAY-1A's brief). */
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
  } satisfies Record<CompletionState, string>,
  /** The press answered that the card already holds a play — nothing was written over it. */
  kept: 'This card already has a play — left as it was',
  loadError: (why: string): string => `Could not read the cards: ${why}`,
  accountsError: (why: string): string => `Could not read the accounts: ${why}`,
}

export default en
