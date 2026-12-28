import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/**
 * A plan he placed by hand in MetaTrader, held open against the lapse rule (UX-11A2, the reviewer's M4; D-1037) —
 * `FARSI_COPY_REVIEW.md` §136, PROPOSED.
 */
const en = {
  /** The press in the plan's body, beside the closure control — his word. */
  hold: 'Placed by hand',
  /** Its name and tooltip: what the press says of the plan. */
  holdName: 'I placed this plan in MetaTrader by hand — keep it open',
  /** Held: one quiet line, his own clock. */
  held: (time: string): ReactNode => sentence('Placed in MetaTrader by hand · ', time, ' — kept open to the trading day’s end'),
  release: 'Release',
  releaseName: 'Let it close by itself again',
  /** Linked, or ended with the hold standing (D-1276): the mark alone — FARSI_COPY_REVIEW §191 C1, C2, PROPOSED. */
  standing: (time: string): ReactNode => sentence('Placed in MetaTrader by hand · ', time),
  standingReleaseName: 'Take this mark off — my own order is no longer in MetaTrader',
}

export default en
