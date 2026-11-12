import type { ReactNode } from 'react'

import type { ClosedOrderState } from '../../../../shared/schemas/plan-closure.ts'
import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * The cause, as the owner ruled it (§34, 2026-10-09): a closed plan says *why* — «با لغو سفارش معلق در متاتریدر بسته شد» («معلق» by his ruling of 2026-10-13, D-540),
 * never a bare «بست».
 */
const CAUSE: Record<ClosedOrderState, (ticket: ReactNode) => ReactNode> = {
  CANCELED: (ticket) => sentence('با لغو سفارش معلق ', ticket, ' در متاتریدر بسته شد'),
  EXPIRED: (ticket) => sentence('با منقضی شدن سفارش معلق ', ticket, ' بسته شد'),
  REJECTED: (ticket) => sentence('با رد شدن سفارش معلق ', ticket, ' بسته شد'),
}

/** §34, APPROVED 2026-10-09 (withdraw = «کنار گذاشتم», not «لغو کردم», which is MetaTrader's cancel). */
const words: Words<typeof en> = {
  withdraw: 'این پلن را کنار گذاشتم',
  withdrawn: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' کنار گذاشته شد.'),
  reopen: 'باز کردن دوباره',
  /** The inactive plan's chip (UX-8 A6, §121) — the words its two lines already use. */
  state: { MISSED: 'از دست رفت', WITHDRAWN: 'کنار گذاشته شد' },
  byBroker: (ticket: string, state: ClosedOrderState, brokerTime: string): ReactNode =>
    sentence(CAUSE[state](ltr(ticket)), ' (ساعت بروکر ', ltr(brokerTime), ').'),
}

export default words
