import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash, type Route } from './routes.ts'

/** `#/archived` and `#/accounts?backups` (UX-1 item 4). Their own file, so `routes.test.ts` stays as it was. */
describe('the archived accounts and the backups link', () => {
  it('parses each, and builds the same hash back', () => {
    const cases: [string, Route][] = [
      ['#/archived', { name: 'archived' }],
      ['#/accounts?backups', { name: 'accounts', backups: true }],
      ['#/accounts', { name: 'accounts' }],
    ]
    for (const [hash, route] of cases) {
      expect(parseRoute(hash)).toEqual(route)
      expect(routeToHash(route)).toBe(hash)
    }
  })

  it('is not found with anything after it', () => {
    expect(parseRoute('#/archived/x')).toEqual({ name: 'unknown' })
  })
})
