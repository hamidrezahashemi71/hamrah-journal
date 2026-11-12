import { describe, expect, it } from 'vitest'

import { blockedText } from './blocks-text.ts'
import { markedText } from './marks-text.ts'

/**
 * **A #note's paragraphs as `day.md` writes them** (NOTE-1A) — by hand. Red-proofs, each against this file alone: the
 * blank line between two shapes dropped (the plain-after-list case red); a list numbered from 0 (the numbers case red);
 * the marks drawn inside a code run (the code case red).
 */
describe('blockedText', () => {
  it('writes a card with no paragraph attributes exactly as before, byte for byte (C6)', () => {
    const text = 'Part 1\n* his own bullet  \n\nمارکت یک کف بالاتر ساخت'
    const marks = [{ start: 0, end: 6, bold: true as const }, { start: 31, end: 40, tone: 'olive' as const }]
    expect(blockedText(text, marks, null)).toBe(markedText(text, marks))
    expect(blockedText(text, null, null)).toBe(text)
  })

  it('says headings, lists and quotes in Markdown under the card’s ###, with his marks on the words', () => {
    const text = 'Plan\nWhy\nOR-L\nPDL\nfirst\nsecond\nHe said wait\nthen go'
    const blocks = [
      { line: 0, block: 'heading' as const }, { line: 1, block: 'subheading' as const },
      { line: 2, block: 'bullet' as const }, { line: 3, block: 'bullet' as const, dir: 'ltr' as const },
      { line: 4, block: 'number' as const }, { line: 5, block: 'number' as const },
      { line: 6, block: 'quote' as const }, { line: 7, block: 'quote' as const },
    ]
    expect(blockedText(text, [{ start: 9, end: 13, bold: true }], blocks).split('\n')).toEqual([
      '#### Plan', '', '##### Why', '', '- **OR-L**', '- PDL', '', '1. first', '2. second', '', '> He said wait', '> then go',
    ])
  })

  it('fences a code run with its words as typed — no marks inside — and keeps a plain line off the list above it', () => {
    const text = 'if close > OR-H:\n  enter\nplain after'
    const blocks = [{ line: 0, block: 'code' as const }, { line: 1, block: 'code' as const }]
    expect(blockedText(text, [{ start: 0, end: 2, bold: true }], blocks).split('\n')).toEqual(['```', 'if close > OR-H:', '  enter', '```', '', 'plain after'])
    expect(blockedText('a\nb', null, [{ line: 0, block: 'bullet' }]).split('\n')).toEqual(['- a', '', 'b'])
  })

  it('keeps his own blank lines, adds none beside them, and writes a direction as nothing', () => {
    const text = 'Title\n\nbody line\nanother'
    expect(blockedText(text, null, [{ line: 0, block: 'heading' }, { line: 3, dir: 'ltr' }]).split('\n')).toEqual(['#### Title', '', 'body line', 'another'])
  })
})
