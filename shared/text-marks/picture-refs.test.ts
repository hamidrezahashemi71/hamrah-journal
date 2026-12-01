import { describe, expect, it } from 'vitest'

import { linkedSegmentsOf, pictureRefsIn } from './picture-refs.ts'

/**
 * UX-12 item 5 (D-1113): his own forms, as his journal holds them. Red-proofs, each against this file alone: the pattern
 * eating the «)» after the digits (the joined-text case); a number above the card's pictures taken; the word taken inside a
 * longer one; any digit taken; the case of a Latin word minded; a reference's runs drawn without their marks.
 */
const WORDS = ['image', 'عکس']
const found = (text: string, count = 5) => pictureRefsIn(text, WORDS, count).map((ref) => [text.slice(ref.start, ref.end), ref.n])
/** Persian digits, built: the source holds none (`no-locale-digits.test.ts`). */
const farsi = (n: number): string => String.fromCodePoint(0x06f0 + n)

describe('pictureRefsIn', () => {
  it('finds every form he writes, in either pack’s word, and no character more', () => {
    expect(found('عکس 1')).toEqual([['عکس 1', 1]])
    expect(found('عکس1) شکست')).toEqual([['عکس1', 1]])
    expect(found('ورود (عکس2) بود')).toEqual([['عکس2', 2]])
    expect(found('عکس 3)')).toEqual([['عکس 3', 3]])
    expect(found('see image 3, then Image 4 and IMAGE5.')).toEqual([['image 3', 3], ['Image 4', 4], ['IMAGE5', 5]])
    expect(found('عکس 2 و عکس 4')).toEqual([['عکس 2', 2], ['عکس 4', 4]])
    expect(found('خط اول\nعکس 2\nخط سوم')).toEqual([['عکس 2', 2]])
  })

  it('links the first number of «عکس 1 و 2» and no other', () => {
    expect(found('عکس 1 و 2')).toEqual([['عکس 1', 1]])
  })

  it('takes neither another word, nor a Persian digit, nor the word inside a longer one', () => {
    expect(found(`تصویر 4 و عکس ${farsi(2)} و عکس 1${farsi(2)}`)).toEqual([])
    expect(found('برعکس 2 و به‌عکس 2 و عکسم 2 و عکس‌ها 2 و preimage 2 و images 2')).toEqual([])
    expect(found('عکس2م و image 2nd و image 2_a')).toEqual([])
    expect(found('عکس بود، 2 بار')).toEqual([])
  })

  it('takes no number the card has no picture for', () => {
    expect(found('عکس 2 و عکس 3', 2)).toEqual([['عکس 2', 2]])
    expect(found('عکس 0 و عکس 01', 2)).toEqual([])
    expect(found('عکس 1', 0)).toEqual([])
  })

  it('reads a pack’s word as a word, whatever is in it', () => {
    expect(pictureRefsIn('pic.x 2 picax 2', ['pic.x'], 5).map((ref) => ref.n)).toEqual([2])
    expect(pictureRefsIn('anything 2', [], 5)).toEqual([])
  })
})

describe('linkedSegmentsOf — the pieces, joined, are the text', () => {
  const joined = (text: string, marks: Parameters<typeof linkedSegmentsOf>[1]): string =>
    linkedSegmentsOf(text, marks, pictureRefsIn(text, WORDS, 9)).flatMap((piece) => piece.runs.map((run) => run.text)).join('')

  it('for every form, marked and not', () => {
    for (const text of ['', 'عکس 1', 'عکس1) شکست (عکس2) 👍', 'no reference', 'a image 3 b\nعکس 2', 'عکس 1عکس 2']) {
      expect(joined(text, null)).toBe(text)
      if (text.length > 4) expect(joined(text, [{ start: 1, end: 3, bold: true }, { start: 3, end: 5, tone: 'olive' }])).toBe(text)
    }
  })

  it('keeps a mark that crosses the reference’s edge on both sides of it', () => {
    // «see image 2 here»: the mark covers «e imag».
    const text = 'see image 2 here'
    const pieces = linkedSegmentsOf(text, [{ start: 2, end: 8, bold: true }], pictureRefsIn(text, WORDS, 3))
    expect(pieces).toEqual([
      { n: null, runs: [{ text: 'se', style: {} }, { text: 'e ', style: { bold: true } }] },
      { n: 2, runs: [{ text: 'imag', style: { bold: true } }, { text: 'e 2', style: {} }] },
      { n: null, runs: [{ text: ' here', style: {} }] },
    ])
  })
})
