import type { ReactNode } from 'react'

import type { ClosedOrderState } from '../../../../shared/schemas/plan-closure.ts'
import { ltr, sentence } from '../../../app/locale/isolate.ts'

const ENDED: Record<ClosedOrderState, string> = { CANCELED: 'cancelled', EXPIRED: 'expired', REJECTED: 'rejected' }

/**
 * A plan closed — by MetaTrader's order state, or withdrawn by him (day 23B-5) — `FARSI_COPY_REVIEW.md` §34,
 * **APPROVED 2026-10-09**. `byBroker` takes the raw state, so each language says *why* in its own grammar (UX-1).
 */
const words = {
  /** UX-11A1 (§135 APPROVED 2026-11-20): one control — this press by default, «Expired» and «Missed» under its ▾ (items 1 + 8). */
  withdraw: 'Set aside',
  more: 'Close another way',
  expire: 'Expired',
  withdrawn: (time: string): ReactNode => sentence('Withdrawn at ', ltr(time), '.'),
  expired: (time: string): ReactNode => sentence('Expired at ', ltr(time), '.'),
  /** A plan that closed by itself, and why (UX-11 item 14(v), §135): never sent, never placed, or its order ended. */
  lapsed: {
    unsent: (time: string): ReactNode => sentence('Closed by itself at ', ltr(time), ' — never sent.'),
    unplaced: (time: string): ReactNode => sentence('Closed by itself at ', ltr(time), ' — sent and refused.'),
    ended: (time: string): ReactNode => sentence('Closed by itself at ', ltr(time), ' — its order ended and it was not sent again.'),
  },
  reopen: 'Reopen',
  /** The inactive plan's chip (UX-8 A6, §121; §135) — the words its lines use. */
  state: { MISSED: 'Missed', WITHDRAWN: 'Set aside', EXPIRED: 'Expired', LAPSED: 'Closed' },
  byBroker: (ticket: string, state: ClosedOrderState, brokerTime: string): ReactNode =>
    sentence('Closed by MetaTrader: order ', ltr(ticket), ` ${ENDED[state]} at broker `, ltr(brokerTime), '.'),
}

export default words
