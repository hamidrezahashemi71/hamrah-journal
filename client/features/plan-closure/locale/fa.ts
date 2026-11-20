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

/**
 * §34, APPROVED 2026-10-09 (withdraw = «کنار گذاشتم», not «لغو کردم», which is MetaTrader's cancel). Since UX-11A1 (§135,
 * APPROVED 2026-11-20) the press is his own word for it, «کنار گذاشتم» — one control with «منقضی شد» and «از دست رفت» (items 1 + 8).
 */
const words: Words<typeof en> = {
  withdraw: 'کنار گذاشتم',
  /** The control's ▾ — its name and tooltip (§135). */
  more: 'بستن به شکل دیگر',
  expire: 'منقضی شد',
  withdrawn: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' کنار گذاشته شد.'),
  expired: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' منقضی شد.'),
  /** PLAN-CANCEL-1A (D-1045), §138, APPROVED 2026-11-20: closed by itself on its structural cancel's touch. */
  structural: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' با لغو ساختاری بسته شد.'),
  /** A plan that closed by itself, and why (UX-11 item 14(v), §135): never sent, never placed, or its order ended. */
  lapsed: {
    unsent: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' خودش بسته شد — فرستاده نشد.'),
    unplaced: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' خودش بسته شد — فرستاده شد و رد شد.'),
    ended: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' خودش بسته شد — سفارشش تمام شد و دوباره فرستاده نشد.'),
  },
  reopen: 'باز کردن دوباره',
  /** The inactive plan's chip (UX-8 A6, §121; §135) — the words its lines use. */
  state: { MISSED: 'از دست رفت', WITHDRAWN: 'کنار گذاشته شد', EXPIRED: 'منقضی شد', LAPSED: 'بسته شد', STRUCTURAL: 'لغو ساختاری' },
  byBroker: (ticket: string, state: ClosedOrderState, brokerTime: string): ReactNode =>
    sentence(CAUSE[state](ltr(ticket)), ' (ساعت بروکر ', ltr(brokerTime), ').'),
}

export default words
