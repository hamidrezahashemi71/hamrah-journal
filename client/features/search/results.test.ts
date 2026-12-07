import { describe, expect, it } from 'vitest'

import type { SearchAnswer, SearchGroup, SearchItem } from '../../../shared/schemas/search.ts'
import { FIELD, foundCount, groupNameOf, hrefOf, landingOf, rowDateOf, runsOf, shownAnswer, stateWordOf, stepOf } from './results.ts'

/** «جست‌وجو»'s pure part (SEARCH-1 commit 3, D-1177): where a row lands, what is drawn, how the arrows step. */
const item = (over: Partial<SearchItem> = {}): SearchItem => ({
  id: 'id-1', day: '2026-11-17', at: '2026-11-17T10:42:00+03:30', ref: null, symbol: null, text: 'text', marks: [], tags: [], exact: false, state: null, ...over,
})
const place = { accountId: 'acc-1', today: '2026-12-07' }
const group = (over: Partial<SearchGroup>): SearchGroup => ({ of: 'card', kind: 'PLAN', total: 1, items: [item()], ...over })

describe('landingOf — one function for every row’s address (D4)', () => {
  it('a card lands on its own day, naming itself; a review on its day', () => {
    expect(landingOf('card', item(), place)).toEqual({ name: 'month', accountId: 'acc-1', month: '2026-11', day: '2026-11-17', card: 'id-1' })
    expect(landingOf('review', item({ day: '2026-10-02' }), place)).toEqual({ name: 'month', accountId: 'acc-1', month: '2026-10', day: '2026-10-02' })
  })

  it('an open task lands on today, where the waiting list draws it', () => {
    expect(landingOf('wait', item({ day: null }), place)).toEqual({ name: 'month', accountId: 'acc-1', month: '2026-12', day: '2026-12-07' })
  })

  it('a lesson lands on «درس‌ها», naming itself; a play on Settings → «ژورنال»', () => {
    expect(landingOf('lesson', item({ day: null }), place)).toEqual({ name: 'lessons', lesson: 'id-1' })
    expect(landingOf('play', item({ day: null }), place)).toEqual({ name: 'settings', category: 'journal', accountId: 'acc-1' })
  })

  it('its href is the router’s own: under the simulator’s veil a day is the played address, never a date', () => {
    expect(hrefOf('card', item(), place, null)).toBe('#/accounts/acc-1/2026-11?day=2026-11-17&card=id-1')
    expect(hrefOf('card', item(), place, { day: '2026-03-13' })).toBe('#/accounts/acc-1/played?card=id-1')
    expect(hrefOf('review', item(), place, { day: '2026-03-13' })).toBe('#/accounts/acc-1/played')
    expect(hrefOf('lesson', item(), place, { day: '2026-03-13' })).toBe('#/lessons?lesson=id-1')
  })
})

describe('shownAnswer — the answer for the words in the address', () => {
  const answer: SearchAnswer = { q: 'gold', groups: [] }
  it('compares trimmed: «gold » typed keeps «gold»’s answer (the answer echoes q trimmed)', () => {
    expect(shownAnswer(answer, 'gold ', false)).toBe(answer)
    expect(shownAnswer(answer, ' gold', false)).toBe(answer)
  })

  it('drops an answer to other words once nothing is being read, and keeps the last one drawn while the next is read', () => {
    expect(shownAnswer(answer, 'silver', false)).toBeNull()
    expect(shownAnswer(answer, 'silver', true)).toBe(answer)
    expect(shownAnswer(null, 'gold', false)).toBeNull()
  })
})

describe('what a row and a group say', () => {
  it('counts every group’s total, not only the 30 drawn', () => {
    expect(foundCount([group({ total: 42 }), group({ of: 'lesson', kind: null, total: 3 })])).toBe(45)
  })

  it('cuts the snippet at its marks, in order', () => {
    expect(runsOf('limit at M1 then', [{ start: 0, end: 5 }, { start: 9, end: 11 }])).toEqual([
      { text: 'limit', marked: true }, { text: ' at ', marked: false }, { text: 'M1', marked: true }, { text: ' then', marked: false },
    ])
    expect(runsOf('no match', [])).toEqual([{ text: 'no match', marked: false }])
    expect(runsOf('', [])).toEqual([])
  })

  it('names a card group by the registry, any other by its source', () => {
    const names = { lesson: 'Lessons', review: 'Day reviews', wait: 'Waiting list', play: 'Plays' }
    expect(groupNameOf({ of: 'card', kind: 'TRADE' }, (id) => `kind:${id}`, names)).toBe('kind:TRADE')
    expect(groupNameOf({ of: 'review', kind: null }, (id) => `kind:${id}`, names)).toBe('Day reviews')
  })

  it('says a state only when it is not the plain one', () => {
    expect(stateWordOf({ state: 'ACTIVE' })).toBeNull()
    expect(stateWordOf({ state: null })).toBeNull()
    expect(stateWordOf({ state: 'DRAFT' })).toBe('DRAFT')
    expect(stateWordOf({ state: 'RETIRED' })).toBe('RETIRED')
  })

  it('draws no date under the simulator’s veil — the played day’s word in its place', () => {
    expect(rowDateOf({ day: '2026-11-17' }, null)).toEqual({ day: '2026-11-17' })
    expect(rowDateOf({ day: '2026-11-17' }, { day: '2026-03-13' })).toBe('played')
    expect(rowDateOf({ day: null }, null)).toBeNull()
  })
})

describe('stepOf — ↑ / ↓ across the groups (D9)', () => {
  it('↓ from the field enters the first row, and stops on the last', () => {
    expect(stepOf(FIELD, 5, 'ArrowDown')).toBe(0)
    expect(stepOf(2, 5, 'ArrowDown')).toBe(3)
    expect(stepOf(4, 5, 'ArrowDown')).toBe(4)
  })

  it('↑ on the first row goes back to the field, and stays there', () => {
    expect(stepOf(0, 5, 'ArrowUp')).toBe(FIELD)
    expect(stepOf(3, 5, 'ArrowUp')).toBe(2)
    expect(stepOf(FIELD, 5, 'ArrowUp')).toBe(FIELD)
  })

  it('with no rows, the field', () => {
    expect(stepOf(FIELD, 0, 'ArrowDown')).toBe(FIELD)
  })
})
