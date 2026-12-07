import { describe, expect, it } from 'vitest'

import { parseRoute, routeToHash } from './routes.ts'

/** `#/search` — «جست‌وجو» (SEARCH-1, D-1177). Its own file, so `routes.test.ts` stays as it was. */
describe('the search page', () => {
  it('parses the account and the words, and builds the same hash back', () => {
    const route = { name: 'search', accountId: 'acc-1', q: 'gold M1' } as const
    expect(parseRoute(routeToHash(route))).toEqual(route)
    expect(routeToHash(route)).toBe('#/search?account=acc-1&q=gold+M1')
  })

  it('keeps «#», Persian and digits whole through the address — a tag, his words and a price', () => {
    for (const q of ['#سر_صبح', 'لیمیت ۴۱۵۵', '#N-86QQX', 'a & b = c?', 'gold ']) {
      expect(parseRoute(routeToHash({ name: 'search', accountId: 'acc-1', q }))).toEqual({ name: 'search', accountId: 'acc-1', q })
    }
  })

  it('reads no account and no words as none — the journal’s account, an empty field', () => {
    expect(parseRoute('#/search')).toEqual({ name: 'search', accountId: null, q: '' })
    expect(parseRoute('#/search?account=&q=')).toEqual({ name: 'search', accountId: null, q: '' })
    expect(routeToHash({ name: 'search', accountId: null, q: '' })).toBe('#/search')
    expect(routeToHash({ name: 'search', accountId: null, q: 'x' })).toBe('#/search?q=x')
  })

  it('reads anything below it as no page', () => {
    expect(parseRoute('#/search/extra')).toEqual({ name: 'unknown' })
  })

  it('is written the same under the simulator’s veil — only a day’s address is', () => {
    expect(routeToHash({ name: 'search', accountId: 'acc-1', q: 'x' }, { day: '2026-03-13' })).toBe('#/search?account=acc-1&q=x')
  })
})
