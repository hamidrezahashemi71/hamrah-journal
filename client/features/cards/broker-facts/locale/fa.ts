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
}

export default words
