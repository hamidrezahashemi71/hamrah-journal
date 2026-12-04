import type { ReactNode } from 'react'

import { shortMoodName } from '../../../../shared/day-mood/gate.ts'
import type { Mood } from '../../../../shared/schemas/day-mood.ts'

/**
 * **The guard's now, in words** (GUARD-BOX-1, D-1141; `FARSI_COPY_REVIEW.md` §160 rows 1–25) — the side box, its rail, and
 * «وضعیت روز»'s faint line. A part of the live guard's locale (`en.ts` holds it as `now`), in a file of its own so neither
 * grows past the line rule. A measure and the faint line are pairs (UI_DESIGN_SYSTEM §4): the name here, the figure drawn
 * beside it, isolated — so row 17's «{pct}» and row 18's «{time}» are the figure after their name.
 */
const now = {
  close: 'Fold the live guard',
  /** The folded rail's name; `left` arrives isolated for an attribute (`ltrPlain`). */
  rail: (left: string): string => `Live guard — ${left} of today’s risk budget left. Press to open.`,
  railNone: 'Live guard. Press to open.',
  railUnknown: 'Live guard — today’s risk used is unknown. Press to open.',
  /** The four emphasised lines' names (and the faint line's risk, row 17). */
  left: 'Risk left',
  trades: 'Trades',
  daily: 'Daily drawdown',
  total: 'Total drawdown',
  of: 'of',
  /** A figure that cannot be told — on a measure, the rail and the faint line (row 4's «؟»). */
  unknownFigure: '?',
  /** A figure's state, in its mark's name — never colour alone. */
  state: { near: 'near its limit', edge: 'at its limit', unknown: 'cannot be told' },
  /** R1's fact (§1.6): said, never a stop. */
  limitReached: 'The daily loss limit was reached today',
  /** E-6's own reading, lent to the status (D-1148): R1 and R9 are §163 rows 6–7. R9 removes orders; it is no stopped day. */
  stop: {
    R1: 'Day stopped — daily loss limit',
    R6: (n: string, max: string): ReactNode => `Day stopped — trade ${n} of ${max}`,
    R29: (mood: Mood): ReactNode => `Day stopped — mood ${shortMoodName(mood, 'en')}`,
    R9: 'Orders being removed — their risk is more than the budget left',
    dayEnd: 'Day ended',
  },
  /** «وضعیت روز»'s faint line: the guard in two words, and the line's names as a button. */
  faint: {
    watching: 'Watching',
    starting: 'Starting',
    notRunning: 'Not running',
    waiting: 'Waiting',
    idle: 'Idle',
    otherAccount: 'Other account',
    open: 'The live guard now — press for all of it',
    close: 'Fold',
  },
}

export default now
