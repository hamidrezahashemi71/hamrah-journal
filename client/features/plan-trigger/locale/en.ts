import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'

/** «تریگر زد» on a plan made from a prep level (UX-8 A2) — `FARSI_COPY_REVIEW.md` §121. */
const en = {
  /** Where «Send» would be, until he says the trigger fired. */
  press: 'Triggered',
  /** The stamp, beside «Send» once pressed — his own clock, as every time on a card. */
  stamped: (time: string): ReactNode => sentence('Trigger: ', time),
  /** The strip after the press, with its seconds. */
  strip: (time: string, seconds: number): ReactNode => sentence('Trigger ', time, ' stamped · ', String(seconds), ' s'),
  undo: 'Undo',
  dismiss: 'Close',
  /** A press the journal did not take, or an undo it refused. */
  notStamped: 'The trigger was not stamped — press again.',
  notUndone: 'The trigger was not taken back: an order was sent for this plan.',
}

export default en
