import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'

/**
 * The broker's own figures on a card (day 23A) — `FARSI_COPY_REVIEW.md` §28, **approved 2026-10-08**.
 */
const words = {
  commission: 'Commission',
  swap: 'Swap',
  /** The form's read-out: the broker's whole stamp. */
  brokerTime: 'Broker time',
  /** Under the card's own time: `broker 11:35:33`. */
  brokerClock: 'broker',
  /**
   * The price a closing deal was filled at, and how far that was from the stop or the target it was
   * (EXIT-PRICE part 1) — `FARSI_COPY_REVIEW.md` §49, **approved 2026-10-12**. `Exit price 4160.48 · stop slippage −0.25`.
   */
  exitPrice: 'Exit price',
  stopSlippage: 'stop slippage',
  targetSlippage: 'target slippage',
  /**
   * How much of the trade one closing deal closed, when it was only a part (UX-5) — `FARSI_COPY_REVIEW.md` §53.
   * `Closed 1.65 of 3.30` on the result; ` · 1.65 of 3.30` after a close's time in the trade's outcome line.
   */
  closedPart: 'Closed',
  /** How the order that opened a #trade was placed (GREEN-4, 0069) — `FARSI_COPY_REVIEW.md` §122. `Order: Stop`. */
  order: 'Order',
  partOf: (closed: string, whole: string): ReactNode => sentence(ltr(closed), ' of ', ltr(whole)),
}

export default words
