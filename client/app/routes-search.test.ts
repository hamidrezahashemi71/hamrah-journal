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

/** Where a row lands (SEARCH-1 commit 4, D-1178): a day naming a card — also the played day's — and «درس‌ها» naming a lesson. */
describe('the landing addresses', () => {
  const day = { name: 'month', accountId: 'acc-1', month: '2026-11', day: '2026-11-17', card: 'c-1' } as const

  it('a day names its card, and reads it back', () => {
    expect(routeToHash(day)).toBe('#/accounts/acc-1/2026-11?day=2026-11-17&card=c-1')
    expect(parseRoute(routeToHash(day))).toEqual(day)
  })

  it('the played day keeps the card through the veil, and no date reaches the address', () => {
    const veil = { day: '2026-11-17' }
    expect(routeToHash(day, veil)).toBe('#/accounts/acc-1/played?card=c-1')
    expect(parseRoute('#/accounts/acc-1/played?card=c-1', veil)).toEqual(day)
    expect(parseRoute('#/accounts/acc-1/played?card=c-1', { day: null })).toEqual({ name: 'played', accountId: 'acc-1' })
  })

  it('every other day’s address is as it was: no card key, and a reminder’s link unchanged', () => {
    expect(parseRoute('#/accounts/acc-1/2026-11?day=2026-11-17')).not.toHaveProperty('card')
    expect(parseRoute('#/accounts/acc-1/2026-11?day=2026-11-17&card=')).not.toHaveProperty('card')
    expect(routeToHash({ name: 'month', accountId: 'acc-1', month: '2026-11', day: '2026-11-17' })).toBe('#/accounts/acc-1/2026-11?day=2026-11-17')
    expect(routeToHash({ name: 'month', accountId: 'acc-1', month: '2026-11', day: null })).toBe('#/accounts/acc-1/2026-11')
  })

  it('«درس‌ها» names a lesson, and reads it back; without one it is the page as it was', () => {
    expect(routeToHash({ name: 'lessons', lesson: 'l-1' })).toBe('#/lessons?lesson=l-1')
    expect(parseRoute('#/lessons?lesson=l-1')).toEqual({ name: 'lessons', lesson: 'l-1' })
    expect(parseRoute('#/lessons')).toEqual({ name: 'lessons' })
    expect(parseRoute('#/lessons')).not.toHaveProperty('lesson')
    expect(routeToHash({ name: 'lessons' })).toBe('#/lessons')
  })
})
