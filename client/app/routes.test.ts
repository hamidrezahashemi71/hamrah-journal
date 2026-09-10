import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash, type Route } from './routes.ts'

describe('parseRoute', () => {
  it.each(['', '#', '#/', '#/accounts', '#/accounts/'])('%p is the accounts screen', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'accounts' })
  })

  it('reads an account and a month', () => {
    expect(parseRoute('#/accounts/abc-123/2026-09')).toEqual({
      name: 'month',
      accountId: 'abc-123',
      month: '2026-09',
      day: null,
    })
  })

  it('reads the selected day from the query', () => {
    expect(parseRoute('#/accounts/abc-123/2026-09?day=2026-09-09')).toEqual({
      name: 'month',
      accountId: 'abc-123',
      month: '2026-09',
      day: '2026-09-09',
    })
  })

  /**
   * A day belonging to another month would highlight a tab that is not on screen. Dropping it
   * is better than rendering a selection that cannot be seen.
   */
  it('ignores a day that is not in the month being shown', () => {
    expect(parseRoute('#/accounts/abc/2026-09?day=2026-10-01')).toMatchObject({ day: null })
    expect(parseRoute('#/accounts/abc/2026-09?day=2025-09-09')).toMatchObject({ day: null })
  })

  it.each(['2026-09-31', '2026-9-9', 'today', '', '2026-13-01'])(
    'ignores the malformed day %p rather than trusting it',
    (day) => {
      expect(parseRoute(`#/accounts/abc/2026-09?day=${day}`)).toMatchObject({ day: null })
    },
  )

  /** A hand-edited URL should land on a "not found" screen, never on an exception. */
  it.each([
    '#/accounts/abc/2026-13',
    '#/accounts/abc/2026-9',
    '#/accounts/abc/nonsense',
    '#/accounts/abc/2026-09/extra',
    '#/accounts/abc',
    '#/elsewhere',
    '#/elsewhere/deeper',
  ])('resolves %p to unknown instead of throwing', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'unknown' })
  })
})

describe('routeToHash', () => {
  it.each([
    [{ name: 'accounts' } satisfies Route, '#/accounts'],
    [
      { name: 'month', accountId: 'abc', month: '2026-09', day: null } satisfies Route,
      '#/accounts/abc/2026-09',
    ],
    [
      { name: 'month', accountId: 'abc', month: '2026-09', day: '2026-09-09' } satisfies Route,
      '#/accounts/abc/2026-09?day=2026-09-09',
    ],
  ])('builds %o as %s', (route, hash) => {
    expect(routeToHash(route)).toBe(hash)
  })

  it('round-trips every route it can build', () => {
    const routes: Route[] = [
      { name: 'accounts' },
      { name: 'month', accountId: 'abc', month: '2026-09', day: null },
      { name: 'month', accountId: 'abc', month: '2026-12', day: '2026-12-31' },
    ]
    for (const route of routes) {
      expect(parseRoute(routeToHash(route))).toEqual(route)
    }
  })
})
