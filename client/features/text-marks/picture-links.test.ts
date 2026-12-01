import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Marks } from '../../../shared/text-marks/marks.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { IMAGES_WORDS } from '../cards/images/locale/index.ts'
import { READ_WORDS } from '../read-screen/locale/index.ts'
import { TEXT_MARKS_WORDS } from './locale/index.ts'
import { MarkedText } from './MarkedText.tsx'
import { mentionsAPicture, PictureLinksContext } from './pictureLinks.ts'

/**
 * «عکس N» drawn (UX-12 item 5, D-1113) — static markup (D-034). Red-proofs, each against this file alone: the provider
 * ignored (no link); a link drawn with none (today's markup changed); the interface's word alone matched; the number label
 * of a thumbnail or of the read screen saying another word than a reference is written with.
 */
const draw = (text: string, marks: Marks | null, count: number | null, language: 'en' | 'fa' = 'fa'): string => {
  const marked = createElement(MarkedText, { text, marks })
  const linked = count === null ? marked : createElement(PictureLinksContext, { value: { count, go: () => undefined } }, marked)
  return renderToStaticMarkup(createElement(LanguageContext, { value: language }, linked))
}
const textOf = (html: string): string => html.replace(/<[^>]+>/g, '')

describe('MarkedText with the card’s pictures offered', () => {
  it('draws a reference as a press on exactly its own characters, named by where it goes', () => {
    const html = draw('ورود (عکس 2) بود', null, 3)
    expect(html).toMatch(/^ورود \(<button type="button" class="[^"]+" aria-label="رفتن به عکس 2" data-picture-ref="2">عکس 2<\/button>\) بود$/)
  })

  it('reads every pack’s word, whatever the interface’s language', () => {
    expect(draw('عکس 2 and image 3', null, 3, 'en')).toMatch(/data-picture-ref="2">عکس 2<.*data-picture-ref="3">image 3</)
    expect(draw('عکس 2 and image 3', null, 3, 'fa')).toMatch(/data-picture-ref="2">عکس 2<.*data-picture-ref="3">image 3</)
  })

  it('keeps his marks inside the link and the text the text', () => {
    const text = 'see image 2 here'
    const html = draw(text, [{ start: 2, end: 8, bold: true }], 2, 'en')
    expect(textOf(html)).toBe(text)
    expect(html).toMatch(/data-picture-ref="2"><span class="[^"]+" data-mark="true">imag<\/span>e 2<\/button>/)
  })

  it('links nothing above the card’s pictures — and nothing at all with no pictures offered: today’s markup', () => {
    expect(draw('عکس 4', null, 3)).toBe('عکس 4')
    expect(draw('عکس 2', [{ start: 0, end: 3, tone: 'rust' }], null)).toBe(renderToStaticMarkup(createElement(MarkedText, { text: 'عکس 2', marks: [{ start: 0, end: 3, tone: 'rust' }] })))
    expect(draw('عکس 2', null, null)).toBe('عکس 2')
  })
})

describe('one word for a picture, everywhere it is numbered', () => {
  it('a thumbnail’s label and the read screen’s are written as a reference is', () => {
    for (const language of ['en', 'fa'] as const) {
      const word = TEXT_MARKS_WORDS[language].pictureWord
      for (const label of [READ_WORDS[language].image(2), IMAGES_WORDS[language].strip.number(2)]) {
        expect(label.toLowerCase()).toBe(`${word} 2`)
        expect(mentionsAPicture([label], 2)).toBe(true)
      }
    }
  })

  it('a text mentions a picture only by a number the card has', () => {
    expect(mentionsAPicture(['', 'ورود عکس 2'], 2)).toBe(true)
    expect(mentionsAPicture(['عکس 3', 'no reference'], 2)).toBe(false)
  })
})
