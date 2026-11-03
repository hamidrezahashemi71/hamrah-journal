import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash } from './routes.ts'

/** `#/lessons` — «درس‌ها» (MENTOR-1A, D-918). Its own file, so `routes.test.ts` stays as it was. */
describe('the lesson library', () => {
  it('parses, and builds the same hash back — no account: the library is the journal’s', () => {
    expect(parseRoute('#/lessons')).toEqual({ name: 'lessons' })
    expect(parseRoute('#/lessons?account=x')).toEqual({ name: 'lessons' })
    expect(routeToHash({ name: 'lessons' })).toBe('#/lessons')
  })

  it('reads anything below it as no page', () => {
    expect(parseRoute('#/lessons/extra')).toEqual({ name: 'unknown' })
  })
})
