import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash } from './routes.ts'

/** `#/terminal` — the MetaTrader page (day 16). Its own file, so `routes.test.ts` stays as it was. */
describe('the MetaTrader route', () => {
  it.each(['#/terminal', '#terminal', '#/terminal/'])('reads %p', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'terminal' })
  })

  it.each(['#/terminal/extra', '#/terminals'])('keeps %p unknown', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'unknown' })
  })

  it('round-trips', () => {
    expect(routeToHash({ name: 'terminal' })).toBe('#/terminal')
    expect(parseRoute(routeToHash({ name: 'terminal' }))).toEqual({ name: 'terminal' })
  })
})
