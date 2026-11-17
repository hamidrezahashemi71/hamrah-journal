import type { ReactNode } from 'react'

/**
 * How a `#trade` was taken (session 6) — `FARSI_COPY_REVIEW.md` §48. An option of a select is plain text, so the
 * answers and the setup's own choices are strings.
 *
 * **A setup's name and its checklist's wording are not words here** (SET-1, 0029): they are his own, rows of the
 * Settings list, one wording in whichever language he typed it. Until then `items` held SP2L v1.0's eight lines in
 * both languages; they are that row's now, in the Farsi he approved (§48, D-507). `reviewState.test.ts` holds that
 * every mistake of the registry has its words in both languages.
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
  adherence: { label: 'Did I follow my plan?' },
  mistakes: { label: 'Mistakes' },
  mistake: {
    ENTERED_EARLY: 'Entered early',
    CHASED: 'Chased the entry', // SMB7-A: his brief's words (§113)
    NO_STOP: 'No stop, or stop set late',
    MOVED_STOP: 'Moved stop away',
    EXITED_EARLY: 'Exited early', // SMB7-A: his brief's words (§113)
    IGNORED_EXIT_PLAN: 'Ignored exit plan',
    OVERSIZED: 'Oversized',
    REVENGE: 'Revenge / overtrading',
    OUTSIDE_HOURS: 'Outside my hours',
    IGNORED_NEWS: 'Ignored news',
    ADDED_TO_LOSER: 'Added to a loser',
    PRE_SPEND: 'Pre-spent unearned profit',
  },
  /** The one-click proposal on a card whose position a guard rule alerted on. Never applied by anything but the click. */
  propose: (tag: string, rule: string): ReactNode => `Tag “${tag}” (${rule})`,
  proposeError: 'The tag was not saved.',
  /**
   * A mistake the journal reads off a closed trade's own stored facts (SMB7-A, D-928) — one press records it, «No» never
   * asks again on this card. `FARSI_COPY_REVIEW.md` §113, APPROVED 2026-11-04. Figures Latin; ×ATR and R as the plan form says them.
   */
  suggest: {
    label: 'Suggested mistake',
    ask: (tag: string): string => `${tag}?`,
    accept: 'Record this mistake',
    dismiss: 'No',
    chase: (multiple: string, k: string): string => `Filled ${multiple}×ATR past the plan’s level (line ${k}×ATR)`,
    earlyExit: {
      TARGET: (r: string): string => `Closed by hand; after the exit the plan reached its target (${r}R)`,
      FOLLOW_MARK: (r: string): string => `Closed by hand; after the exit the plan reached ${r}R`,
    },
    stopWidened: (count: string): string => `The stop widened ${count}×`,
  },
  /** The small line on a `#trade` in the day view: setup · plan · mistakes, with a dash where he has not answered. */
  line: {
    setup: (name: string): ReactNode => `Setup ${name}`,
    setupInherited: (name: string, from: string): ReactNode => `Setup ${name} (${from})`,
    noSetup: 'Setup —',
    adherence: (answer: string): ReactNode => `As planned: ${answer.toLowerCase()}`,
    noAdherence: 'As planned? —',
    mistakes: (count: string): ReactNode => `Mistakes ${count}`,
  },
}

export default words
