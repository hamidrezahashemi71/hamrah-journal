import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../../app/locale/isolate.ts'
import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * `FARSI_COPY_REVIEW.md` §28 — **APPROVED by the owner, 2026-10-08**: `سواپ` as written, and the stamp under
 * the card's time reads `ساعت بروکر 11:35:33`.
 */
const words: Words<typeof en> = {
  commission: 'کمیسیون',
  swap: 'سواپ',
  brokerTime: 'زمان بروکر',
  brokerClock: 'ساعت بروکر',
  // §49, APPROVED by the owner, 2026-10-12 — «اسلیپیج» is his choice; «حد ضرر» and «حد سود» are §37's, reused.
  exitPrice: 'قیمت خروج',
  stopSlippage: 'اسلیپیج حد ضرر',
  targetSlippage: 'اسلیپیج حد سود',
  // §53 (UX-5) — both RULED by the owner, 2026-10-12: «حجم بسته‌شده», and the figure with its unit. Figures stay Latin and isolated.
  closedPart: 'حجم بسته‌شده',
  // §122 (GREEN-4), PROPOSED — his brief's own line, «سفارش: Stop»; MetaTrader's word stays Latin.
  order: 'سفارش',
  partOf: (closed: string, whole: string): ReactNode => sentence(ltr(closed), ' از ', ltr(whole), ' لات'),
}

export default words
