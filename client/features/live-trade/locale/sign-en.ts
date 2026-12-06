import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * **A live trade's sign, in words** (UX-13 item 3, D-1165; `FARSI_COPY_REVIEW.md` §166 rows 2–4, APPROVED 2026-12-06 09:50) — its tooltip,
 * and as an attribute (`attributeText`) its name. A part of the live lines' locale (`en.ts` holds it as `sign`), in a file
 * of its own so neither grows past the line rule. `time` is the read's own clock, as «آخرین خواندن از متاتریدر» prints it,
 * isolated here (`ltr`, D-1157).
 */
const live = {
  open: (time: string): ReactNode => sentence('Open in MetaTrader — last read ', ltr(time)),
  /** "Cannot be told" — with the read's time when there is a read of this account to name, without one when there is none. */
  unknown: (time: string | null): ReactNode => (time === null ? 'Its state in MetaTrader is not known now' : sentence('Its state in MetaTrader is not known now — last read ', ltr(time))),
  /** "Cannot be told" while MetaTrader does not answer (item 8's words). */
  silent: 'MetaTrader is not answering — its state is not known',
}

export default live
