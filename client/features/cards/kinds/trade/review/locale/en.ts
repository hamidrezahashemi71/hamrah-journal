import type { ReactNode } from 'react'

/**
 * How a `#trade` was taken (session 6) — `FARSI_COPY_REVIEW.md` §48. An option of a select is plain text, so the
 * answers and the setup's own choices are strings. A setup's name (`SP2L v1.0`) is the registry's, not a word here.
 *
 * `items` is keyed by the setup's id and then the item's: a checklist belongs to a version. `registry.test.ts` holds
 * that every item and every mistake of the two registries has its words in both languages.
 */
const words = {
  setup: {
    label: 'Setup',
    blank: 'Not tagged',
    none: 'No setup (discretionary)',
    inherited: 'from leg 1',
  },
  checklist: { title: 'Entry checklist' },
  answer: { YES: 'Yes', NO: 'No', PARTLY: 'Partly', blank: 'Not answered' },
  items: {
    'SP2L@1.0': {
      '1': 'M15 trend is with the trade',
      '2': 'Not an EGAP',
      '3': 'Inside the time window (09:30–12:00 New York)',
      '4': 'A base before the spike',
      '5': 'Spike of 3 candles or fewer',
      '6': 'Breakout candle closed outside the base',
      '7': 'Follow-through body fully outside the base',
      '8': 'FVG is there',
    },
  },
  adherence: { label: 'Did I follow my plan?' },
  mistakes: { label: 'Mistakes' },
  mistake: {
    ENTERED_EARLY: 'Entered early',
    CHASED: 'Chased / entered late',
    NO_STOP: 'No stop, or stop set late',
    MOVED_STOP: 'Moved stop away',
    EXITED_EARLY: 'Exited early (fear)',
    IGNORED_EXIT_PLAN: 'Ignored exit plan',
    OVERSIZED: 'Oversized',
    REVENGE: 'Revenge / overtrading',
    OUTSIDE_HOURS: 'Outside my hours',
    IGNORED_NEWS: 'Ignored news',
    ADDED_TO_LOSER: 'Added to a loser',
  },
  /** The one-click proposal on a card whose position a guard rule alerted on. Never applied by anything but the click. */
  propose: (tag: string, rule: string): ReactNode => `Tag “${tag}” (${rule})`,
  proposeError: 'The tag was not saved.',
  /** The small line on a `#trade` in the day view: setup · plan · mistakes, with a dash where he has not answered. */
  line: {
    setup: (name: string): ReactNode => `Setup ${name}`,
    setupInherited: (name: string, from: string): ReactNode => `Setup ${name} (${from})`,
    noSetup: 'Setup —',
    adherence: (answer: string): ReactNode => `Plan: ${answer.toLowerCase()}`,
    noAdherence: 'Plan —',
    mistakes: (count: string): ReactNode => `Mistakes ${count}`,
  },
}

export default words
