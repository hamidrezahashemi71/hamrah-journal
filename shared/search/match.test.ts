import { describe, expect, it } from 'vitest'

import { matchItem, rangesIn, type Haystack } from './match.ts'
import { searchTermsOf } from './terms.ts'

/** **The one matching rule** (SEARCH-1 D3; D-1174): every term, any order; ranges back in what he wrote. */
const item = (text: string, more: Partial<Omit<Haystack, 'text'>> = {}): Haystack => ({ text, fields: [], tags: [], refs: [], ...more })
const matches = (haystack: Haystack, query: string): boolean => matchItem(haystack, searchTermsOf(query)).matched

describe('an item matches a query', () => {
  it('when every term matches, in any order', () => {
    const note = item('London swept the low, then New York reversed')
    expect(matches(note, 'york london')).toBe(true)
    expect(matches(note, 'london tokyo'), 'AND: one term missing is no match').toBe(false)
  })

  it('across a half-space, a space or none — and the marks fall on what he wrote', () => {
    const note = item('امروز می\u200cروم سراغ طلا')
    for (const typed of ['میروم', 'می روم', 'مي\u200cروم']) expect(matches(note, typed), typed).toBe(true)
    expect(matchItem(note, searchTermsOf('میروم')).ranges).toEqual([{ start: 6, end: 12 }])
  })

  it('by any of its fields, never by a term across two of them', () => {
    const card = item('Range held', { fields: ['EURUSD', 'M1'] })
    expect(matches(card, 'eurusd m1')).toBe(true)
    expect(matches(card, 'sdm1'), 'no term spans two fields').toBe(false)
    expect(matchItem(card, searchTermsOf('eurusd')).ranges, 'matched by a field alone: nothing in its text is marked').toEqual([])
  })

  it('by a tag’s key, or by «#x» as he wrote it', () => {
    expect(matches(item('no words', { tags: ['سر صبح'] }), '#سر_صبح')).toBe(true)
    expect(matches(item('Sat out the open #NoTrade'), '#notrade')).toBe(true)
    expect(matches(item('Sat out the open'), '#notrade')).toBe(false)
  })

  it('by a ref only when it is one of its refs, whole — never a longer one holding it', () => {
    expect(matches(item('', { refs: ['X-ABCDE'] }), 'x-abcde')).toBe(true)
    expect(matches(item('see #X-ABCDEF', { refs: ['X-ABCDEF'] }), 'X-ABCDE'), 'a ref grown on a clash is another card').toBe(false)
  })

  it('matches nothing when nothing is left to match', () => {
    expect(matches(item('a'), 'a')).toBe(false)
  })
})

describe('the ranges', () => {
  it('are sorted and disjoint, every occurrence, touching runs merged', () => {
    expect(rangesIn('gold, gold and Gold', ['gold'])).toEqual([{ start: 0, end: 4 }, { start: 6, end: 10 }, { start: 15, end: 19 }])
    expect(rangesIn('abcdef', ['abc', 'cde'])).toEqual([{ start: 0, end: 5 }])
  })

  it('cover the harakat inside a matched word, back in the original', () => {
    expect(rangesIn('یک م\u064eعامله', ['معامله'])).toEqual([{ start: 3, end: 10 }])
  })
})
