import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §34, PROPOSED (23B-5). */
const words: Words<typeof en> = {
  withdraw: 'این پلن را کنار گذاشتم',
  withdrawn: (time: string): ReactNode => sentence('ساعت ', ltr(time), ' کنار گذاشته شد.'),
  reopen: 'باز کردن دوباره',
  ended: { CANCELED: 'لغو شد', EXPIRED: 'منقضی شد', REJECTED: 'رد شد' },
  byBroker: (ticket: string, state: string, brokerTime: string): ReactNode =>
    sentence('متاتریدر بستش: سفارش ', ltr(ticket), ' در ساعت بروکر ', ltr(brokerTime), ` ${state}.`),
}

export default words
