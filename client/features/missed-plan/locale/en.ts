import type { ReactNode } from 'react'

import { sentence } from '../../../app/locale/isolate.ts'
import type { HypoOutcome } from '../../../../shared/schemas/missed-facts.ts'

/** A missed `#plan` and what it would have done (GREEN-3 B) — `FARSI_COPY_REVIEW.md` §81. */
const en = {
  /** On an open plan, beside «Record the trade»: he saw it and did not take it. */
  mark: 'Missed',
  /** On the plan once marked: when, and the verdict once read. */
  missed: (time: string): ReactNode => sentence('Missed at ', time, '.'),
  verdict: {
    TARGET: 'Would have reached its target',
    STOP: 'Would have hit its stop',
    NEITHER: 'Neither — not filled, or no level touched by the day’s end',
    AMBIGUOUS: 'Unknown — one bar held both',
  } satisfies Record<HypoOutcome, string>,
  /** No verdict yet: no bars, or the day still running — never NEITHER. */
  unread: 'Not read yet',
  undo: 'Undo',
}

export default en
