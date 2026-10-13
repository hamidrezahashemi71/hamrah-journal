import { describe, expect, it } from 'vitest'

import { dayEnded, reviewGate, type Balances } from './gate.ts'

/**
 * **The review's gate** (owner's ruling, 2026-10-13, D-541): offered only for a closed broker day that is reconciled;
 * otherwise a reason, and nothing written. Pure, so every refusal is pinned here without a terminal.
 *
 * The clock is pinned to the one the journal measured: the broker at UTC+3 (180 minutes), his own machine anywhere —
 * `now` is an instant, and the broker's date is that instant plus the measured offset, never his local date.
 */
const BROKER_UTC_PLUS_3 = 180
const DAY = '2026-10-12'
const EQUAL: Balances = { state: 'reconciled', journal_minor: 10_094_867, mt5_minor: 10_094_867 }
/** 23:59:59 on the 12th and 00:00:00 on the 13th, on the BROKER's clock. */
const LAST_SECOND = new Date('2026-10-12T20:59:59Z')
const NEXT_DAY = new Date('2026-10-12T21:00:00Z')

describe('whether a broker day has ended', () => {
  it('goes by the broker’s own date, to the second', () => {
    expect(dayEnded(DAY, LAST_SECOND, BROKER_UTC_PLUS_3)).toBe(false)
    expect(dayEnded(DAY, NEXT_DAY, BROKER_UTC_PLUS_3)).toBe(true)
  })

  it('is not known without a measured clock — never assumed from his own', () => {
    expect(dayEnded(DAY, NEXT_DAY, null)).toBeNull()
  })
})

describe('the review’s gate', () => {
  it('is open for a closed day whose balances are equal to the cent, and hands back the two it found', () => {
    expect(reviewGate(DAY, NEXT_DAY, BROKER_UTC_PLUS_3, EQUAL)).toEqual({ offered: true, reconciled: { journal_minor: 10_094_867, mt5_minor: 10_094_867 } })
  })

  it('refuses a day that has not ended, whatever MetaTrader says', () => {
    expect(reviewGate(DAY, LAST_SECOND, BROKER_UTC_PLUS_3, EQUAL)).toEqual({ offered: false, refusal: { reason: 'day-not-ended' } })
  })

  it('refuses a journal a cent away from MetaTrader, naming the difference', () => {
    const off: Balances = { state: 'differs', journal_minor: 10_094_867, mt5_minor: 10_094_868, difference_minor: 1 }
    expect(reviewGate(DAY, NEXT_DAY, BROKER_UTC_PLUS_3, off)).toEqual({ offered: false, refusal: { reason: 'not-reconciled', difference_minor: 1 } })
  })

  it('refuses when MetaTrader cannot be read — an absent terminal is not a difference of zero', () => {
    const absent: Balances = { state: 'unavailable', unavailable: { reason: 'connector' } }
    const other: Balances = { state: 'unavailable', unavailable: { reason: 'binding', binding: 'mismatched', terminal_login: 1 } }
    expect(reviewGate(DAY, NEXT_DAY, BROKER_UTC_PLUS_3, absent)).toEqual({ offered: false, refusal: { reason: 'cannot-reconcile', detail: 'connector' } })
    expect(reviewGate(DAY, NEXT_DAY, BROKER_UTC_PLUS_3, other)).toEqual({ offered: false, refusal: { reason: 'cannot-reconcile', detail: 'mismatched' } })
  })

  it('refuses equal balances when the broker’s clock was never measured: the day cannot be said to have ended', () => {
    expect(reviewGate(DAY, NEXT_DAY, null, EQUAL)).toEqual({ offered: false, refusal: { reason: 'clock-unknown' } })
  })
})
