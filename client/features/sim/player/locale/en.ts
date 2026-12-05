import type { ReactNode } from 'react'

/**
 * The mechanical player's words (SIM-4) — the switch in the transport bar, its one reason, the day's quiet line and the
 * badge on its cards. `FARSI_COPY_REVIEW.md` §106. Dollars first, R after (RESEARCH_RULES R5).
 */
const en = {
  switch: 'Mechanical player',
  noRiskPct: 'Your SIM account has no risk %: the player takes nothing',
  line: (net: string, currency: string, r: string | null, trades: number): ReactNode =>
    `Mechanical: ${net} ${currency}${r === null ? '' : ` · ${r}R`} · ${String(trades)} ${trades === 1 ? 'trade' : 'trades'}`,
  open: (count: number): string => `${String(count)} open`,
  noTrade: 'Mechanical: no trade',
  badge: 'Mechanical',
  failed: 'The player did not switch — try again',
  held: 'An earlier mechanical account still holds the player\'s login: delete it under Accounts to start a new one',
}

export default en
