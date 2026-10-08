import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/** A plan closed — by MetaTrader's order state, or withdrawn by him (day 23B-5) — `FARSI_COPY_REVIEW.md` §34, **PROPOSED**. */
const words = {
  withdraw: 'I withdrew this plan',
  withdrawn: (time: string): ReactNode => sentence('Withdrawn at ', ltr(time), '.'),
  reopen: 'Reopen',
  ended: { CANCELED: 'cancelled', EXPIRED: 'expired', REJECTED: 'rejected' },
  byBroker: (ticket: string, state: string, brokerTime: string): ReactNode =>
    sentence('Closed by MetaTrader: order ', ltr(ticket), ` ${state} at broker `, ltr(brokerTime), '.'),
}

export default words
