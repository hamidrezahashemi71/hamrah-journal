import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { InsertionLine, MovedMark } from './index.ts'
import { FEED_MOVE_WORDS } from './locale/index.ts'

/** **A moved card, drawn** (FEED-MOVE-1, D-1184) — static markup (D-034): the mark's words, and the line nothing reads aloud. */
const draw = (node: ReactNode, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, node))

describe('a moved card', () => {
  it('the mark says in words what it is, in either language, and is no Tab stop', () => {
    for (const language of ['fa', 'en'] as const) {
      const html = draw(createElement(MovedMark), language)
      expect(html).toContain('data-moved-mark')
      expect(html).toContain(FEED_MOVE_WORDS[language].mark)
      expect(html).toMatch(/<svg[^>]*width="12"/)
      expect(html).not.toContain('tabindex')
    }
  })

  it('the line is one out-of-flow element, unseen by a screen reader, at each of its three places', () => {
    for (const place of ['between', 'first', 'last'] as const) {
      expect(draw(createElement(InsertionLine, { place }))).toMatch(new RegExp(`^<span class="[^"]+" data-insertion-line="${place}" aria-hidden="true"></span>$`))
    }
  })

  it('counts the seconds in Latin digits, isolated in his language', () => {
    expect(draw(FEED_MOVE_WORDS.en.moved(15))).toBe('Moved · 15 s')
    expect(draw(FEED_MOVE_WORDS.fa.moved(15))).toMatch(/جابه‌جا شد · .*15.* ثانیه/)
  })
})
