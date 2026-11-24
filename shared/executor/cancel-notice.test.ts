import { describe, expect, it } from 'vitest'

import { CANCEL_NOTICE_WORDS, cancelNoticeOf, orderNameOf } from './cancel-notice.ts'
import { REFUSAL_WORDS, refusalWordsOf } from './refusal-words.ts'

/**
 * **A refused cancel, said — the page's toast and the desktop window alike** (EXEC-CANCEL-1, §148): the order by its plan's
 * symbol, side and lots — by its ticket when its plan is gone for good; why, in the refusal's own words; that the order is
 * still in MetaTrader. No money, no P&L, never "it is gone".
 */
const HIS = { symbol: 'XAUUSD', direction: 'SHORT', lots_hundredths: 16, ticket: 'ORDER:405048097' } as const

describe('an order’s name', () => {
  it('is its plan’s symbol, side and lots, in the language’s own words', () => {
    expect(orderNameOf(HIS, CANCEL_NOTICE_WORDS.fa)).toBe('XAUUSD فروش 0.16')
    expect(orderNameOf({ ...HIS, direction: 'LONG', lots_hundredths: 5 }, CANCEL_NOTICE_WORDS.en)).toBe('XAUUSD buy 0.05')
  })

  it('is its ticket when its plan is gone for good', () => {
    expect(orderNameOf({ symbol: null, direction: null, lots_hundredths: null, ticket: 'ORDER:405048097' }, CANCEL_NOTICE_WORDS.fa)).toBe('#405048097')
  })
})

describe('the refusal’s sentence', () => {
  it('says which order, MetaTrader’s true reason with its code, and that the order is still there — his case of 2026-11-23', () => {
    const why = refusalWordsOf('SEND_FAILED', 10_031, REFUSAL_WORDS.fa)
    expect(CANCEL_NOTICE_WORDS.fa.refused(orderNameOf(HIS, CANCEL_NOTICE_WORDS.fa), why))
      .toBe('متاتریدر لغو سفارش XAUUSD فروش 0.16 را نپذیرفت: متاتریدر به سرور بروکر وصل نبود (کد 10031) — سفارش هنوز در متاتریدر است.')
    expect(CANCEL_NOTICE_WORDS.en.refused(orderNameOf(HIS, CANCEL_NOTICE_WORDS.en), refusalWordsOf('DISABLED', null, REFUSAL_WORDS.en)))
      .toBe('MetaTrader refused to cancel XAUUSD sell 0.16: the executor is switched off — the order is still in MetaTrader.')
  })
})

describe('the desktop window’s notice (D-1090)', () => {
  it('one line — the toast’s sentence — and the quiet line, MetaTrader’s moment on the broker’s clock', () => {
    expect(cancelNoticeOf({ orders: [HIS], code: 'SEND_FAILED', retcode: 10_031, atBroker: '2026-11-23T10:56:16' }, CANCEL_NOTICE_WORDS.fa, REFUSAL_WORDS.fa)).toEqual({
      lines: ['متاتریدر لغو سفارش XAUUSD فروش 0.16 را نپذیرفت: متاتریدر به سرور بروکر وصل نبود (کد 10031) — سفارش هنوز در متاتریدر است.'],
      quiet: '10:56 بروکر',
    })
  })

  it('a CANCEL_ALL’s orders named together, in either language', () => {
    const two = [HIS, { ...HIS, symbol: 'US30', direction: 'LONG', lots_hundredths: 10 } as const]
    expect(cancelNoticeOf({ orders: two, code: 'DISABLED', retcode: null, atBroker: '2026-11-23T10:56:16' }, CANCEL_NOTICE_WORDS.en, REFUSAL_WORDS.en)).toEqual({
      lines: ['MetaTrader refused to cancel XAUUSD sell 0.16, US30 buy 0.10: the executor is switched off — the order is still in MetaTrader.'],
      quiet: '10:56 broker time',
    })
    expect(cancelNoticeOf({ orders: two, code: 'DISABLED', retcode: null, atBroker: '2026-11-23T10:56:16' }, CANCEL_NOTICE_WORDS.fa, REFUSAL_WORDS.fa).lines[0])
      .toContain('XAUUSD فروش 0.16، US30 خرید 0.10')
  })
})
