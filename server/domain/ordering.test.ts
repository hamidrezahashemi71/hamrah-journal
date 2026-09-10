import { describe, expect, it } from 'vitest'

import { compareCards, nextSortIndex, type OrderableCard } from './ordering.ts'

describe('nextSortIndex', () => {
  it('starts an empty day at zero', () => {
    expect(nextSortIndex(null)).toBe(0)
  })

  it.each([
    { max: 0, expected: 1 },
    { max: 4, expected: 5 },
    { max: 41, expected: 42 },
  ])('puts the next card after $max', ({ max, expected }) => {
    expect(nextSortIndex(max)).toBe(expected)
  })
})

describe('compareCards', () => {
  const card = (id: string, occurredAt: string, sortIndex: number): OrderableCard => ({
    id,
    occurred_at: occurredAt,
    sort_index: sortIndex,
  })

  it('puts the earlier instant first', () => {
    const early = card('b', '2026-09-09T09:00:00+03:30', 5)
    const late = card('a', '2026-09-09T10:00:00+03:30', 0)
    expect([late, early].sort(compareCards).map((c) => c.id)).toEqual(['b', 'a'])
  })

  /** The case the tiebreakers exist for: cards saved in the same second. */
  it('breaks a tied instant by sort_index, then by id', () => {
    const cards = [
      card('zzz', '2026-09-09T10:00:00+03:30', 2),
      card('mmm', '2026-09-09T10:00:00+03:30', 1),
      card('aaa', '2026-09-09T10:00:00+03:30', 1),
    ]
    expect([...cards].sort(compareCards).map((c) => c.id)).toEqual(['aaa', 'mmm', 'zzz'])
  })

  /**
   * The bug this comparator had until the day-3 review caught it.
   *
   * `occurred_at` carries a UTC offset and the user may edit it, so two cards can hold
   * different offsets. Compared as strings, the one that happened LATER sorts first.
   */
  it('orders by the real instant, not by the text of the timestamp', () => {
    const later = card('a', '2026-09-09T23:45:00+03:30', 0) // 20:15Z
    const earlier = card('b', '2026-09-10T00:15:00+04:30', 0) // 19:45Z — happened first

    // The trap: as plain strings, the later card compares smaller.
    expect(later.occurred_at < earlier.occurred_at).toBe(true)

    expect([later, earlier].sort(compareCards).map((c) => c.id)).toEqual(['b', 'a'])
  })

  it('treats the same instant written two ways as tied', () => {
    const tehran = card('a', '2026-09-09T23:30:00+03:30', 0)
    const utc = card('b', '2026-09-09T20:00:00+00:00', 0)

    // Same moment, different text: the instant ties, so the id breaks it.
    expect([utc, tehran].sort(compareCards).map((c) => c.id)).toEqual(['a', 'b'])
  })

  it('is a total order — sorting twice gives the same answer', () => {
    const cards = [
      card('c', '2026-09-09T10:00:00+03:30', 1),
      card('a', '2026-09-09T10:00:00+03:30', 1),
      card('b', '2026-09-09T09:00:00+03:30', 1),
    ]
    const once = [...cards].sort(compareCards).map((c) => c.id)
    const twice = [...cards].reverse().sort(compareCards).map((c) => c.id)
    expect(twice).toEqual(once)
  })

  it('returns 0 only for the same card', () => {
    const one = card('a', '2026-09-09T10:00:00+03:30', 1)
    expect(compareCards(one, { ...one })).toBe(0)
  })
})
