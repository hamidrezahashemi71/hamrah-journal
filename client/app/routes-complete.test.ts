import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash, type Route } from './routes.ts'

/**
 * `#/complete?account=:id&from&to` — «تکمیل داده‌ها» (PLAYS-1B item 1, D-996). Its own file, as `routes-stats.test.ts`.
 * Red-proof, against this file alone: a day read without the calendar check.
 */
describe('the completion page', () => {
  it('parses with and without its account and range, and builds the same hash back', () => {
    const cases: [string, Route][] = [
      ['#/complete', { name: 'complete', accountId: null, from: null, to: null }],
      ['#/complete?account=a%2Fb', { name: 'complete', accountId: 'a/b', from: null, to: null }],
      ['#/complete?account=x&from=2026-10-01&to=2026-10-31', { name: 'complete', accountId: 'x', from: '2026-10-01', to: '2026-10-31' }],
    ]
    for (const [hash, route] of cases) {
      expect(parseRoute(hash)).toEqual(route)
      expect(routeToHash(route)).toBe(hash)
    }
  })

  it('reads a day the calendar does not hold as no day, and anything below it as no page', () => {
    expect(parseRoute('#/complete?account=x&from=2026-09-31&to=10%2F31')).toEqual({ name: 'complete', accountId: 'x', from: null, to: null })
    expect(parseRoute('#/complete?account=')).toEqual({ name: 'complete', accountId: null, from: null, to: null })
    expect(parseRoute('#/complete/extra')).toEqual({ name: 'unknown' })
  })
})
