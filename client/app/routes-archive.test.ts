import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash, type Route } from './routes.ts'

/**
 * `#/archived` (UX-1 item 4), `#/backups` (UX-3 item 4) and `#/settings` (SET-1). Their own file, so `routes.test.ts`
 * stays as it was.
 */
describe('the archived accounts, the backups page and the settings page', () => {
  it('parses each, and builds the same hash back', () => {
    const cases: [string, Route][] = [
      ['#/archived', { name: 'archived' }],
      ['#/backups', { name: 'backups' }],
      ['#/settings', { name: 'settings' }],
      ['#/accounts', { name: 'accounts' }],
    ]
    for (const [hash, route] of cases) {
      expect(parseRoute(hash)).toEqual(route)
      expect(routeToHash(route)).toBe(hash)
    }
  })

  it('is not found with anything after it', () => {
    expect(parseRoute('#/archived/x')).toEqual({ name: 'unknown' })
    expect(parseRoute('#/backups/x')).toEqual({ name: 'unknown' })
    expect(parseRoute('#/settings/setups')).toEqual({ name: 'unknown' })
  })

  /** UX-3: the panel left the accounts page, so its old address is the accounts page and nothing more. */
  it('reads the old backups link as the accounts page', () => {
    expect(parseRoute('#/accounts?backups')).toEqual({ name: 'accounts' })
  })
})
