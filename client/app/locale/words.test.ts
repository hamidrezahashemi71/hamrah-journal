import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ltr } from './isolate.ts'
import { wordsFor, type LocalePair } from './useWords.ts'

/** The words mechanism's two pure halves (D-163): which locale answers, and what isolating a figure adds. */

const PAIR: LocalePair<{ title: string; count: (n: string) => string }> = {
  en: { title: 'Accounts', count: (n) => `${n} cards` },
  fa: { title: 'حساب‌ها', count: (n) => `${n} کارت` },
}

describe('wordsFor', () => {
  it('answers in the language asked for, sentences included', () => {
    expect(wordsFor(PAIR, 'en').title).toBe('Accounts')
    expect(wordsFor(PAIR, 'fa').title).toBe('حساب‌ها')
    expect(wordsFor(PAIR, 'fa').count('12')).toBe('12 کارت')
  })
})

describe('ltr', () => {
  it('wraps a figure in a left-to-right bdi', () => {
    expect(renderToStaticMarkup(ltr('4402.00'))).toBe('<bdi dir="ltr">4402.00</bdi>')
  })

  /** `screen-vs-row.ts` reads figures from `textContent`: isolation must add nothing a parser would see. */
  it('adds no character to the text around it', () => {
    const sentence = createElement('span', null, 'Target ', ltr('4402.00'), ' reaches it.')
    expect(renderToStaticMarkup(sentence).replace(/<[^>]+>/g, '')).toBe('Target 4402.00 reaches it.')
  })
})
