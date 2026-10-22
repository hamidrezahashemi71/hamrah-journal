import type { ReactNode } from 'react'

/**
 * **The prop challenge on the header** (PROP-2, `FARSI_COPY_REVIEW.md` §80): its line and the breach banner. Every figure
 * arrives formatted and Latin.
 */
const en = {
  phase: { '1': 'Phase 1', '2': 'Phase 2', funded: 'Funded' },
  target: (pct: string): ReactNode => `target ${pct}%`,
  reached: (signedPct: string): ReactNode => `reached ${signedPct}%`,
  days: (n: string, min: string | null): ReactNode => (min === null ? `trading days ${n}` : `trading days ${n} of ${min}`),
  total: (pct: string, limit: string): ReactNode => `total drawdown ${pct}% of ${limit}%`,
  /** The simulation rule (RESET_ROADMAP §2): until he archives the account. */
  banner: 'Account breached — simulation: no trading until next week',
  breachOf: { R30: 'daily drawdown', R31: 'total drawdown' },
  breachDetail: (what: string, day: string | null): string => (day === null ? `${what}, from the closed balance` : `${what}, broker day ${day}`),
  hint: 'Phase change is yours: a new phase is a new login — a new journal account.',
}

export default en
