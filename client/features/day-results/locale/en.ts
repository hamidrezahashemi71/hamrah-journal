import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/**
 * **«کارنامهٔ روز» — one day's results** (DAY-STATS-1 §6, D-1158; `FARSI_COPY_REVIEW.md` §165). A line is pairs
 * (UI_DESIGN_SYSTEM §4 «The pair»): a sentence function takes its figures already drawn — isolated, in their ink — so each
 * language puts them where it reads them («11 معامله», "Trades 11"). Loading and «دوباره» are COMMON's.
 */
const en = {
  title: 'The day’s results',
  close: 'Fold the day’s results',
  /** The folded rail's name; the R arrives isolated for an attribute (`ltrPlain`). */
  rail: (r: string): string => `The day’s results — net ${r}. Press to open.`,
  /** The same, when not every closed trade has an R: the rail draws no figure. */
  railPartial: (n: string, of: string): string => `The day’s results — R for ${n} of ${of}. Press to open.`,
  railNone: 'The day’s results. Press to open.',
  trades: (n: ReactNode): ReactNode => sentence('Trades ', n),
  ideas: (n: ReactNode): ReactNode => sentence('Ideas ', n),
  ideasHint: 'The legs of one pyramid are one idea',
  open: (n: ReactNode): ReactNode => sentence('Open ', n),
  wins: (n: ReactNode): ReactNode => sentence('Won ', n),
  losses: (n: ReactNode): ReactNode => sentence('Lost ', n),
  flat: (n: ReactNode): ReactNode => sentence('Breakeven ', n),
  flatHint: 'Net exactly 0',
  net: 'Net',
  /** After the net's R, faint, when not every closed trade has one. */
  rOf: (n: ReactNode, of: ReactNode): ReactNode => sentence('R for ', n, ' of ', of),
  noR: 'No R',
  avgWin: 'Average win',
  avgLoss: 'Average loss',
  /** After a side's mean R, faint, when fewer than all of its trades have one. */
  avgOf: (n: ReactNode, of: ReactNode): ReactNode => sentence(n, ' of ', of),
  balance: 'Balance',
  changeHint: 'The day’s profit or loss over the balance it started from — deposits and withdrawals are not in it',
  againstStart: 'Against the day’s start',
  movedOtherwise: 'The balance’s change differs from the trades’ net — a close on another day, a result with no trade, a deposit or withdrawal, or an open trade’s costs',
  adherence: (yes: ReactNode, of: ReactNode): ReactNode => sentence('Per plan ', yes, ' of ', of),
  partly: (n: ReactNode): ReactNode => sentence('Partly ', n),
  unanswered: (n: ReactNode): ReactNode => sentence('Unanswered ', n),
  best: 'Best trade',
  /** The best trade's press: its name and tooltip. */
  bestGo: (side: string | null, time: string): string => (side === null ? `Go to the trade of ${time}` : `Go to the ${side} trade of ${time}`),
  side: { LONG: 'Buy', SHORT: 'Sell' },
  none: 'No trade was recorded on this day.',
  loadError: 'The day’s results were not read.',
}

export default en
