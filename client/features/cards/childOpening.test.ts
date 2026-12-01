import { describe, expect, it } from 'vitest'

import { childOpening } from './childOpening.ts'
import { composeOccurredAt } from './time.ts'

/**
 * UX-12 item 7 (D-1115). Red-proofs, each against this file alone: the clock always (a child on a past day refused); the
 * parent's minute without its second (the trade's case); the parent's date dropped; the parent always.
 */
const at = (iso: string): Date => new Date(iso)
/** The instant the form would save, with the opening untouched — and whether the attach's own rule would take it. */
const saved = (now: string, day: string, parent: string): string => {
  const opening = childOpening(at(now), day, parent)
  return composeOccurredAt(opening.date, opening.time, opening.keep)
}
const offset = (() => { const minutes = -new Date('2026-12-01T12:00:00Z').getTimezoneOffset(); const sign = minutes < 0 ? '-' : '+'; const two = (n: number): string => String(n).padStart(2, '0'); return `${sign}${two(Math.floor(Math.abs(minutes) / 60))}:${two(Math.abs(minutes) % 60)}` })()
const local = (day: string, time: string): string => `${day}T${time}${offset}`

describe('childOpening', () => {
  const DAY = '2026-12-01'

  it('is the clock, as any new card’s, once the parent is behind it', () => {
    const now = local(DAY, '13:40:20')
    expect(childOpening(at(now), DAY, local(DAY, '12:05:33'))).toMatchObject({ time: '13:40', date: DAY })
    expect(saved(now, DAY, local(DAY, '12:05:33'))).toBe(local(DAY, '13:40:00'))
  })

  it('in the parent’s own minute: the parent’s second with it — and the clock when the parent has none', () => {
    const now = local(DAY, '12:05:50')
    expect(saved(now, DAY, local(DAY, '12:05:33'))).toBe(local(DAY, '12:05:33'))
    expect(saved(now, DAY, local(DAY, '12:05:00'))).toBe(local(DAY, '12:05:00'))
  })

  it('never before a parent written for later, or on a past day’s tab', () => {
    expect(saved(local(DAY, '09:10:00'), DAY, local(DAY, '11:30:00'))).toBe(local(DAY, '11:30:00'))
    const past = '2026-11-27'
    expect(saved(local(DAY, '09:10:00'), past, local(past, '15:20:05'))).toBe(local(past, '15:20:05'))
    expect(saved(local(DAY, '16:10:00'), past, local(past, '15:20:05')), 'the later of the two, on the tab’s day').toBe(local(past, '16:10:00'))
  })

  it('a time typed later as the parent’s minute — or a draft put back on it — keeps the parent’s second', () => {
    const opening = childOpening(at(local(DAY, '13:40:20')), DAY, local(DAY, '12:05:33'))
    expect(composeOccurredAt(opening.date, '12:05', opening.keep)).toBe(local(DAY, '12:05:33'))
    expect(composeOccurredAt(opening.date, '12:06', opening.keep)).toBe(local(DAY, '12:06:00'))
  })

  it('a parent written under another offset lends neither its offset nor its second to the clock', () => {
    const elsewhere = '2026-12-01T04:05:33-05:00' // 12:35:33 in Tehran
    const opening = childOpening(at(local(DAY, '23:40:00')), DAY, elsewhere)
    expect(opening).toEqual({ time: '23:40', date: DAY, keep: undefined })
    expect(composeOccurredAt(opening.date, opening.time, opening.keep)).toBe(local(DAY, '23:40:00'))
  })

  it('under a card that happened on the next date, filed on this tab: that date', () => {
    const next = '2026-12-02'
    const opening = childOpening(at(local(DAY, '23:50:00')), DAY, local(next, '00:15:00'))
    expect(opening).toEqual({ time: '00:15', date: next, keep: local(next, '00:15:00') })
  })
})
