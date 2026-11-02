import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash, type Route } from './routes.ts'

/** `#/stats?account=:id` — «آمار» (STATS-1A, D-893). Its own file, so `routes.test.ts` stays as it was. */
describe('the statistics page', () => {
  it('parses with and without its account, and builds the same hash back', () => {
    const cases: [string, Route][] = [
      ['#/stats', { name: 'stats', accountId: null }],
      ['#/stats?account=a%2Fb', { name: 'stats', accountId: 'a/b' }],
    ]
    for (const [hash, route] of cases) {
      expect(parseRoute(hash)).toEqual(route)
      expect(routeToHash(route)).toBe(hash)
    }
  })

  it('reads an empty account as none, and anything below it as no page', () => {
    expect(parseRoute('#/stats?account=')).toEqual({ name: 'stats', accountId: null })
    expect(parseRoute('#/stats/extra')).toEqual({ name: 'unknown' })
  })
})
