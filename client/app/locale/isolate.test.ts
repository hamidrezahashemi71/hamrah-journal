import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ltr, ltrPlain, sentence } from './isolate.ts'

/**
 * **A figure keeps its sign and its unit inside a Farsi sentence** (D-163; GUARD-BOX-1 C1, D-1139): on screen through a
 * `<bdi dir="ltr">`, which adds no character; in an attribute — which takes no element — through the two isolate marks.
 */
const codes = (text: string): number[] => [...text].map((char) => char.codePointAt(0) ?? 0)

describe('ltrPlain', () => {
  it('wraps the figure in U+2066 … U+2069 and leaves the figure itself as it was', () => {
    expect(codes(ltrPlain('−4.01R'))).toEqual([0x2066, ...codes('−4.01R'), 0x2069])
    expect(codes(ltrPlain(''))).toEqual([0x2066, 0x2069])
  })

  it('is plain text for an attribute — a string, never an element', () => {
    expect(typeof ltrPlain('75 %')).toBe('string')
    expect(`نگهبان ریسک — ${ltrPlain('75 %')} باقی است`).toHaveLength('نگهبان ریسک — 75 % باقی است'.length + 2)
  })
})

describe('ltr and sentence (unchanged)', () => {
  it('isolate the figure with an element and add no character to the text', () => {
    expect(renderToStaticMarkup(sentence('افت ', ltr('9.78%')))).toBe('افت <bdi dir="ltr">9.78%</bdi>')
  })
})
