import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { attributeText, ltr, ltrPlain, sentence } from './isolate.ts'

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

describe('attributeText', () => {
  it('keeps each isolated figure isolated in an attribute — the marks where the screen has its <bdi>', () => {
    const said = sentence('سقف ریسک روزانه ', ltr('2,000.00 USD'), ' · ریسک مصرف‌شده ', ltr('496.00 USD'), '.')
    expect(attributeText(said)).toBe(`سقف ریسک روزانه ${ltrPlain('2,000.00 USD')} · ریسک مصرف‌شده ${ltrPlain('496.00 USD')}.`)
  })

  it('leaves plain words plain, and draws nothing for nothing', () => {
    expect(attributeText('Daily risk budget 2,000.00 USD.')).toBe('Daily risk budget 2,000.00 USD.')
    expect(attributeText(null)).toBe('')
    expect(attributeText([false, 'a', 1])).toBe('a1')
  })
})
