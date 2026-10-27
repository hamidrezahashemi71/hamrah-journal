import { describe, expect, it } from 'vitest'

import { sessionOver, sessionProgress } from './progress.ts'

/** Broker-clock seconds of 12 March 2025 at hh:mm (SIM-K1: the digits are the broker's wall clock). */
const at = (hhmm: string): number => Date.parse(`2025-03-12T${hhmm}:00Z`) / 1000

describe('the session’s progress, 01:00 → 23:59', () => {
  it('is 0 at and before 01:00, 1000 at 23:59, and half-way at 12:29', () => {
    expect(sessionProgress(at('00:30'))).toBe(0)
    expect(sessionProgress(at('01:00'))).toBe(0)
    expect(sessionProgress(at('12:29'))).toBe(500)
    expect(sessionProgress(at('23:59'))).toBe(1000)
  })

  it('counts whole minutes: a second into a minute is still that minute', () => {
    expect(sessionProgress(at('01:01') + 59)).toBe(sessionProgress(at('01:01')))
    expect(sessionProgress(at('01:01'))).toBe(1)
  })

  it('is over on 23:59 and not a minute before', () => {
    expect(sessionOver(at('23:58'))).toBe(false)
    expect(sessionOver(at('23:59'))).toBe(true)
    expect(sessionOver(at('01:00'))).toBe(false)
  })
})
