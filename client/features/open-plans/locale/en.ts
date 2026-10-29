import type { ReactNode } from 'react'

/**
 * Risk in open plans on the plan form — `FARSI_COPY_REVIEW.md` §8/§14. The strip these words were first written for
 * left in UX-6A item 3 (D-811).
 */
const en = {
  /** Risk in open plans (14, D-204) — the plan form's line. The strip and its total left in UX-6A item 3 (D-811). */
  risk: {
    withThisPlan: (count: number, pct: string): ReactNode =>
      `With your ${String(count)} open plan${count === 1 ? '' : 's'}, this takes you to ${pct}.`,
  },
}

export default en
