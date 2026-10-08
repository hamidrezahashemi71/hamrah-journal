import type { Words } from '../../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * **PROPOSED, awaiting the owner's ruling** — `FARSI_COPY_REVIEW.md` §28 (day 23A). `بروکر` and `کمیسیون`
 * are words he already approved (§23, §25); `سواپ` is new.
 */
const words: Words<typeof en> = {
  commission: 'کمیسیون',
  swap: 'سواپ',
  brokerTime: 'زمان بروکر',
  brokerClock: 'بروکر',
}

export default words
