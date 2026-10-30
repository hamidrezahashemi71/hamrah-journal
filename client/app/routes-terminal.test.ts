import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash } from './routes.ts'

/**
 * `#/terminal` — the MetaTrader page (day 16), since TERM-1 «آیا همه‌چیز وصل است؟»: the account it was opened for and
 * the row it opens on, both optional. Its own file, so `routes.test.ts` stays as it was.
 */
const PLAIN = { name: 'terminal', accountId: null, row: null } as const
const ID = '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803'

describe('the MetaTrader route', () => {
  it.each(['#/terminal', '#terminal', '#/terminal/'])('reads %p', (hash) => {
    expect(parseRoute(hash)).toEqual(PLAIN)
  })

  it.each(['#/terminal/extra', '#/terminals'])('keeps %p unknown', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'unknown' })
  })

  it('reads the account it was opened for and the row it opens on (TERM-1 item 4)', () => {
    expect(parseRoute(`#/terminal?account=${ID}&row=instruments`)).toEqual({ name: 'terminal', accountId: ID, row: 'instruments' })
    expect(parseRoute('#/terminal?row=elsewhere')).toEqual(PLAIN)
  })

  it('round-trips', () => {
    expect(routeToHash(PLAIN)).toBe('#/terminal')
    expect(parseRoute(routeToHash(PLAIN))).toEqual(PLAIN)
    const opened = { name: 'terminal', accountId: ID, row: 'instruments' } as const
    expect(routeToHash(opened)).toBe(`#/terminal?account=${ID}&row=instruments`)
    expect(parseRoute(routeToHash(opened))).toEqual(opened)
  })
})
