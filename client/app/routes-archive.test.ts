import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash, type Route } from './routes.ts'

/**
 * `#/archived` (UX-1 item 4) and `#/settings` (SET-1; by category since UX-6B, D-819), and `#/backups` (UX-3 item 4) —
 * since UX-6B Settings' «پشتیبان». Their own file, so `routes.test.ts` stays as it was.
 */
describe('the archived accounts and the settings page', () => {
  it('parses each, and builds the same hash back', () => {
    const cases: [string, Route][] = [
      ['#/archived', { name: 'archived' }],
      ['#/settings/account', { name: 'settings', category: 'account', accountId: null }],
      ['#/settings/connections', { name: 'settings', category: 'connections', accountId: null }],
      ['#/settings/chat?account=a%2Fb', { name: 'settings', category: 'chat', accountId: 'a/b' }],
      ['#/settings/backup', { name: 'settings', category: 'backup', accountId: null }],
      ['#/accounts', { name: 'accounts' }],
    ]
    for (const [hash, route] of cases) {
      expect(parseRoute(hash)).toEqual(route)
      expect(routeToHash(route)).toBe(hash)
    }
  })

  it('a bare #/settings is the first category, and #/backups is «پشتیبان»', () => {
    expect(parseRoute('#/settings')).toEqual({ name: 'settings', category: 'account', accountId: null })
    expect(parseRoute('#/settings?account=x')).toEqual({ name: 'settings', category: 'account', accountId: 'x' })
    expect(parseRoute('#/backups')).toEqual({ name: 'settings', category: 'backup', accountId: null })
  })

  it('is not found with anything after it, or a category that is not one', () => {
    expect(parseRoute('#/archived/x')).toEqual({ name: 'unknown' })
    expect(parseRoute('#/backups/x')).toEqual({ name: 'unknown' })
    expect(parseRoute('#/settings/setups')).toEqual({ name: 'unknown' })
    expect(parseRoute('#/settings/account/x')).toEqual({ name: 'unknown' })
  })

  /** UX-3: the panel left the accounts page, so its old address is the accounts page and nothing more. */
  it('reads the old backups link as the accounts page', () => {
    expect(parseRoute('#/accounts?backups')).toEqual({ name: 'accounts' })
  })
})
