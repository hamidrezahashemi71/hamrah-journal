import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/** **«نقشهٔ عملکرد»** (HEATMAP-1, D-1233; `FARSI_COPY_REVIEW.md` §182). A figure arrives as text and is isolated here. */
const en = {
  title: 'Performance map',
  earlier: 'Previous 6 months',
  later: 'Next 6 months',
  grid: 'Days',
  trades: 'Trades',
  wins: 'Won',
  losses: 'Lost',
  winRate: 'Win rate',
  net: 'Net',
  best: 'Best day',
  worst: 'Worst day',
  /** A cell's tooltip, its second line. */
  counts: (trades: number, wins: number, losses: number): ReactNode =>
    sentence(ltr(String(trades)), trades === 1 ? ' trade · ' : ' trades · ', ltr(String(wins)), ' won · ', ltr(String(losses)), ' lost'),
  noTrade: 'No trade',
  noStart: 'No colour: this day has no balance to start from',
  notRead: 'The map was not read.',
  weekdays: { sunday: 'Sunday', monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday' },
}

export default en
