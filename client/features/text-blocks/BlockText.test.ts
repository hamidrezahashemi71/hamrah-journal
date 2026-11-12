import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Blocks } from '../../../shared/text-blocks/blocks.ts'
import type { Marks } from '../../../shared/text-marks/marks.ts'
import { MarkedText } from '../text-marks/MarkedText.tsx'
import { BlockText } from './BlockText.tsx'

/**
 * **What the feed and the read screen draw of a card's text** (READ-1, NOTE-1A) — static markup (D-034). Red-proofs, each
 * against this file alone: the hidden line break dropped (the offsets case red — the box's text is no longer the body);
 * a paragraph's own `dir` not drawn (the RTL/LTR case red); the `<p>` of a card with no paragraphs given `data-blocks`
 * (the unchanged-markup case red).
 */
const draw = (text: string, marks: Marks | null, blocks: Blocks | null, where: 'feed' | 'read' = 'feed'): string =>
  renderToStaticMarkup(createElement(BlockText, { text, marks, blocks, className: 'body', where }))

/** The text a selection reads: every text node, hidden or not, in order — `Range.toString()`'s answer. */
const textOfMarkup = (html: string): string =>
  html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')

describe('BlockText', () => {
  it('draws a card with no paragraph attributes exactly as before — the one <p dir="auto"> with its marks', () => {
    const body = 'بخش ۱\n* his own bullet  \n\nHigher low here.'
    const marks: Marks = [{ start: 0, end: 5, bold: true }, { start: 25, end: 31, tone: 'rust' }]
    // Today's markup, as `NoteView` and `ReadPage` wrote it before NOTE-1A.
    expect(draw(body, marks, null)).toBe(renderToStaticMarkup(createElement('p', { className: 'body', dir: 'auto', 'data-prose': true }, createElement(MarkedText, { text: body, marks }))))
    expect(draw(body, null, null, 'read')).toBe(renderToStaticMarkup(createElement('p', { className: 'body', dir: 'auto', 'data-read-text': true }, body)))
  })

  it('draws headings, lists, a quote and a code run as their elements', () => {
    const html = draw('Plan\nWhy\nOR-L\nPDL\nfirst\nsecond\nwait\nif x:\n  go', null, [
      { line: 0, block: 'heading' }, { line: 1, block: 'subheading' }, { line: 2, block: 'bullet' }, { line: 3, block: 'bullet' },
      { line: 4, block: 'number' }, { line: 5, block: 'number' }, { line: 6, block: 'quote' }, { line: 7, block: 'code' }, { line: 8, block: 'code' },
    ])
    expect(html).toMatch(/<div class="body [^"]*" dir="ltr" data-blocks="true" data-prose="true">/)
    expect(html).toMatch(/<h3[^>]*>Plan/)
    expect(html).toMatch(/<h4[^>]*>Why/)
    expect(html).toMatch(/<ul[^>]*><li[^>]*>OR-L.*<\/li><li[^>]*>PDL.*<\/li><\/ul>/s)
    expect(html).toMatch(/<ol[^>]*><li[^>]*>first.*<\/li><li[^>]*>second.*<\/li><\/ol>/s)
    expect(html).toMatch(/<blockquote[^>]*><p[^>]*>wait/)
    expect(html).toMatch(/<pre[^>]*><code[^>]*>if x:.*<\/code><code[^>]*> {2}go<\/code><\/pre>/s)
  })

  it('keeps the box’s text the body, offset for offset — the read screen’s marks are counted in it', () => {
    const body = 'عنوان\n\n* one  \ntwo\n'
    const blocks: Blocks = [{ line: 0, block: 'heading' }, { line: 2, block: 'bullet' }, { line: 3, block: 'bullet' }]
    expect(textOfMarkup(draw(body, [{ start: 0, end: 5, bold: true }, { start: 7, end: 10, tone: 'olive' }], blocks, 'read'))).toBe(body)
  })

  it('draws RTL and LTR paragraphs in one note, each with its own direction, the rest the note’s own', () => {
    const html = draw('یادداشت فارسی\nEnglish paragraph\nادامه', null, [{ line: 1, dir: 'ltr' }, { line: 2, dir: 'rtl' }])
    expect(html).toMatch(/<div class="body [^"]*" dir="rtl" data-blocks/)
    expect(html).toMatch(/<p[^>]*dir="ltr"[^>]*>English paragraph/)
    expect(html).toMatch(/<p[^>]*dir="rtl"[^>]*>ادامه/)
    expect(html).toMatch(/<p class="[^"]*" data-line="0">یادداشت/)
  })
})
