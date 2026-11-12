import type { ReactNode } from 'react'

import type { ClosedOrderState } from '../../../../shared/schemas/plan-closure.ts'
import { ltr, sentence } from '../../../app/locale/isolate.ts'

const ENDED: Record<ClosedOrderState, string> = { CANCELED: 'cancelled', EXPIRED: 'expired', REJECTED: 'rejected' }

/**
 * A plan closed — by MetaTrader's order state, or withdrawn by him (day 23B-5) — `FARSI_COPY_REVIEW.md` §34,
 * **APPROVED 2026-10-09**. `byBroker` takes the raw state, so each language says *why* in its own grammar (UX-1).
 */
const words = {
  withdraw: 'I withdrew this plan',
  withdrawn: (time: string): ReactNode => sentence('Withdrawn at ', ltr(time), '.'),
  reopen: 'Reopen',
  /** The inactive plan's chip (UX-8 A6, §121) — the words its two lines already use. */
  state: { MISSED: 'Missed', WITHDRAWN: 'Set aside' },
  byBroker: (ticket: string, state: ClosedOrderState, brokerTime: string): ReactNode =>
    sentence('Closed by MetaTrader: order ', ltr(ticket), ` ${ENDED[state]} at broker `, ltr(brokerTime), '.'),
}

export default words
