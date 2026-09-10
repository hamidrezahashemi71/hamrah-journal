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
