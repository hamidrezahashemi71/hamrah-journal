import { describe, expect, it } from 'vitest'

import { TURN_UP_WORDS, turnUpNoticeOf } from './turn-up-notice.ts'

/** **The window of an order that turned up** (EXEC-SENT-1, D-1104; `FARSI_COPY_REVIEW.md` §152 strings 8 and 8b, APPROVED). */
const FACTS = { ticket: 'ORDER:405771851', plan: 'P-VY1FE', anotherLive: false, atBroker: '2026-11-24T13:07:41' } as const

describe('an order recorded as not placed that is in MetaTrader after all', () => {
  it('names the order by MetaTrader’s number and the plan by its reference, at the broker’s minute', () => {
    expect(turnUpNoticeOf(FACTS, TURN_UP_WORDS.fa)).toEqual({ lines: ['سفارش 405771851 از پلن P-VY1FE در متاتریدر هست، با اینکه «گذاشته نشد» ثبت شده بود.'], quiet: '13:07 بروکر' })
    expect(turnUpNoticeOf(FACTS, TURN_UP_WORDS.en)).toEqual({ lines: ['Order 405771851 of plan P-VY1FE is in MetaTrader, though it was recorded as not placed.'], quiet: '13:07 broker time' })
  })

  it('says there are two when the plan holds another live order — a line of its own', () => {
    expect(turnUpNoticeOf({ ...FACTS, anotherLive: true }, TURN_UP_WORDS.fa).lines[1]).toBe('اکنون دو سفارش این پلن در متاتریدر است — یکی را همان‌جا بردارید.')
    expect(turnUpNoticeOf({ ...FACTS, anotherLive: true }, TURN_UP_WORDS.en).lines[1]).toBe('Two orders of this plan are in MetaTrader now — remove one there.')
  })

  it('names the order alone when its plan was destroyed for good (M6)', () => {
    expect(turnUpNoticeOf({ ...FACTS, plan: null }, TURN_UP_WORDS.fa).lines).toEqual(['سفارش 405771851 در متاتریدر هست، با اینکه «گذاشته نشد» ثبت شده بود.'])
    expect(turnUpNoticeOf({ ...FACTS, plan: null }, TURN_UP_WORDS.en).lines).toEqual(['Order 405771851 is in MetaTrader, though it was recorded as not placed.'])
  })
})
