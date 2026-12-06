import { describe, expect, it } from 'vitest'

import { rangesIn } from '../../../shared/search/match.ts'
import { SNIPPET_LONGEST, snippetOf } from './snippet.ts'

/** **A row's line** (SEARCH-1 D12; D-1175): ≤ 160 units around the first match, cut at a space, «…» where cut. */
const marked = (snippet: { text: string; marks: readonly { start: number; end: number }[] }): string[] =>
  snippet.marks.map((mark) => snippet.text.slice(mark.start, mark.end))

describe('a snippet', () => {
  it('is the whole text when it fits, its marks as matched', () => {
    const text = 'London swept the low'
    expect(snippetOf(text, rangesIn(text, ['swept']))).toEqual({ text, marks: [{ start: 7, end: 12 }] })
  })

  it('draws a line break as a space — one unit for one, so the marks still fall on their words', () => {
    const text = 'first line\nsecond line\r\nthird'
    const snippet = snippetOf(text, rangesIn(text, ['third']))
    expect(snippet.text).toBe('first line second line  third')
    expect(marked(snippet)).toEqual(['third'])
  })

  it('cuts a long text around its first match, at a space, «…» on each side it is cut', () => {
    const words = Array.from({ length: 80 }, (_unused, at) => `word${String(at)}`)
    const text = words.join(' ')
    const snippet = snippetOf(text, rangesIn(text, ['word40']))
    expect(snippet.text.length).toBeLessThanOrEqual(SNIPPET_LONGEST)
    expect(snippet.text.startsWith('…word')).toBe(true)
    expect(snippet.text.endsWith('…')).toBe(true)
    expect(snippet.text.slice(1, -1).split(' ').every((word) => words.includes(word)), 'no word cut in half').toBe(true)
    expect(marked(snippet)).toEqual(['word40'])
  })

  it('with no mark — matched by a field, a tag or a ref — is the text’s start', () => {
    const text = 'x'.repeat(100) + ' ' + 'y'.repeat(100)
    const snippet = snippetOf(text, [])
    expect(snippet.text.startsWith('xxx')).toBe(true)
    expect(snippet.marks).toEqual([])
    expect(snippetOf('', [])).toEqual({ text: '', marks: [] })
  })

  it('never splits a pair of surrogates at a cut', () => {
    // No space near the match, so no cut can fall back on one: 40 units before «target» is the low half of a pair.
    const text = '\u{1F4C8}'.repeat(120) + 'ztarget' + '\u{1F4C9}'.repeat(120)
    const snippet = snippetOf(text, rangesIn(text, ['target']))
    expect(snippet.text.startsWith('…'), 'cut at its start').toBe(true)
    const high = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff
    const low = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff
    for (let at = 0; at < snippet.text.length; at += 1) {
      const unit = snippet.text.charCodeAt(at)
      if (high(unit)) expect(low(snippet.text.charCodeAt(at + 1)), `a high half at ${String(at)} keeps its low half`).toBe(true)
      if (low(unit)) expect(high(snippet.text.charCodeAt(at - 1)), `a low half at ${String(at)} has its high half`).toBe(true)
    }
    expect(marked(snippet)).toEqual(['target'])
  })
})
