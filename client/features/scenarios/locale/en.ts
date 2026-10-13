import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/**
 * A `#plan`'s either/or alternatives and the analysis it was drawn from (PLAN-1) — `FARSI_COPY_REVIEW.md` §56.
 * A scenario's name is his own words, one wording in whichever language he typed it.
 */
const en = {
  legend: 'Scenario',
  label: 'Scenario name',
  alternativeTo: 'Either/or with',
  /** The blank choice of both selects: this plan stands alone / was drawn from no analysis. */
  none: 'None',
  analysis: 'From analysis',
  /** An analysis the plan already names that is not on the day shown: kept as a choice, so opening the form never drops it. */
  analysisKept: 'The analysis already linked',
  /** On the card: the other plans of its group, each by his name for it — or by its time when he gave none. */
  siblings: (names: ReactNode): ReactNode => sentence('Either/or with: ', names),
  drawnFrom: (time: string): ReactNode => `From the analysis of ${time}`,
  drawnFromAnother: 'From an analysis of another day',
  notTaken: 'Not taken — the other scenario was filled.',
  deleteOrderReminder: 'If its pending order is still in MetaTrader, delete it there. The journal never touches orders.',
}

export default en
