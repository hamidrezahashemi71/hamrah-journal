import type { ReactNode } from 'react'

/**
 * The open-plans strip — `FARSI_COPY_REVIEW.md` §8. Byte-identical to before 12b-3: several specs find the strip
 * as the region named `Open plans`.
 */
const en = {
  heading: 'Open plans',
  empty: 'Nothing open. A plan stays here until a trade is recorded from it.',
  /** Risk in open plans (14, D-204) — the strip's line, and the plan form's. */
  risk: {
    label: 'At risk in open plans',
    boundary: 'Plans with a stop and a size. Trades not yet closed are not counted.',
    /** Said when at least one either/or group was counted once (PLAN-1) — `FARSI_COPY_REVIEW.md` §56. */
    groupedOnce: 'Either/or plans are counted once, at the largest.',
    withThisPlan: (count: number, pct: string): ReactNode =>
      `With your ${String(count)} open plan${count === 1 ? '' : 's'}, this takes you to ${pct}.`,
  },
}

export default en
