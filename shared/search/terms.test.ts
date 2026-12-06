import { describe, expect, it } from 'vitest'

import { hasTerms, MOST_TERMS, searchTermsOf, tagKeyOf } from './terms.ts'

/** **What he types, read as terms** (SEARCH-1 D3; D-1174): words, `#tag`, refs by equality; two letters at least; eight at most. */
describe('a query, read as terms', () => {
  it('splits words on any run of space, each folded', () => {
    expect(searchTermsOf('  London   مي\u200cروم ')).toEqual({ words: ['london', 'میروم'], tags: [], refs: [], tooShort: false })
  })

  it('reads a ref with or without «#», in any case — upper-cased, for equality', () => {
    expect(searchTermsOf('N-7K3QM').refs).toEqual(['N-7K3QM'])
    expect(searchTermsOf('#n-7k3qm').refs).toEqual(['N-7K3QM'])
    expect(searchTermsOf('#A-P5HM1'), 'a ref, never a tag').toEqual({ words: [], tags: [], refs: ['A-P5HM1'], tooShort: false })
  })

  it('reads «#x» that is not a ref as a tag term: its key and its written form', () => {
    expect(searchTermsOf('#سر_صبح').tags).toEqual([{ tag: 'سرصبح', written: '#سر_صبح' }])
    expect(tagKeyOf('سر صبح')).toBe(tagKeyOf('#سرصبح'.slice(1)))
    expect(searchTermsOf('#NoTrade').tags).toEqual([{ tag: 'notrade', written: '#notrade' }])
  })

  it('drops a term under two folded characters, and says when nothing is left', () => {
    expect(searchTermsOf('a London').words).toEqual(['london'])
    expect(searchTermsOf('a \u064e # b')).toEqual({ words: [], tags: [], refs: [], tooShort: true })
    expect(searchTermsOf('   ').tooShort, 'nothing typed is not too short').toBe(false)
    expect(hasTerms(searchTermsOf('a b'))).toBe(false)
    expect(hasTerms(searchTermsOf('ab'))).toBe(true)
  })

  it('keeps eight terms at most — nine typed, the first eight read', () => {
    const typed = Array.from({ length: 9 }, (_unused, at) => `w${String(at + 1)}`)
    expect(MOST_TERMS).toBe(8)
    expect(searchTermsOf(typed.join(' ')).words).toEqual(typed.slice(0, 8))
  })

  it('never lets a term hold the fields’ separator or another control character', () => {
    expect(searchTermsOf('sd\u001fm1').words).toEqual(['sd', 'm1'])
  })
})
