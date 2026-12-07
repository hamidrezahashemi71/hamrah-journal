import { describe, expect, it } from 'vitest'

import { dayLandingOf } from './useLanding.ts'

/** A day address's card, gone to once (SEARCH-1 commit 4, D-1178): only on the day it names, and dropped afterwards. */
describe('dayLandingOf', () => {
  const route = { name: 'month', accountId: 'acc-1', month: '2026-11', day: '2026-11-17', card: 'c-1' } as const

  it('lands on the card when the day drawn is the day the address names, and drops only the card', () => {
    expect(dayLandingOf(route, '2026-11-17')).toEqual({ target: 'c-1', drop: { name: 'month', accountId: 'acc-1', month: '2026-11', day: '2026-11-17' } })
    expect(dayLandingOf(route, '2026-11-17')?.drop).not.toHaveProperty('card')
  })

  it('waits while another day is still drawn — the day before the move, kept while the next is read', () => {
    expect(dayLandingOf(route, '2026-11-16')).toBeNull()
  })

  it('has nothing to land on without a card, or on another page', () => {
    expect(dayLandingOf({ name: 'month', accountId: 'acc-1', month: '2026-11', day: '2026-11-17' }, '2026-11-17')).toBeNull()
    expect(dayLandingOf({ name: 'lessons', lesson: 'l-1' }, '2026-11-17')).toBeNull()
  })
})
