import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { NewsMark } from './NewsMark.tsx'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **The news line's marks** (UX-8 A7, GREEN-4; D-985): one per release, filled for high and hollow for medium, each
 * named for a screen reader and adding nothing to the line's text; a minute's names follow each its own mark.
 */
const markup = (importance: 'HIGH' | 'MEDIUM', label: string): string => renderToStaticMarkup(createElement(NewsMark, { importance, label }))

describe('a release’s mark', () => {
  it('is a named image, its shape by importance — never a word in the line’s text', () => {
    for (const [importance, label] of [['HIGH', fa.importance.HIGH], ['MEDIUM', fa.importance.MEDIUM]] as const) {
      const html = markup(importance, label)
      expect(html).toContain(`role="img"`)
      expect(html).toContain(`aria-label="${label}"`)
      expect(html).toContain(`data-news-importance="${importance}"`)
      expect(html).toMatch(/<span [^>]*><\/span>/) // empty: the line's textContent is the names and clocks alone
    }
    expect(markup('HIGH', 'x')).not.toEqual(markup('MEDIUM', 'x'))
  })

  it('puts each name after its own mark, in both languages, separated as the line always was', () => {
    for (const [words, separator] of [[en, ', '], [fa, '، ']] as const) {
      const names = ['ISM', 'CPI'].map((name) => createElement('span', { key: name }, `[mark]${name}`))
      expect(renderToStaticMarkup(words.planGroup('16:00', names) as ReactElement)).toBe(`16:00 · <span>[mark]ISM</span>${separator}<span>[mark]CPI</span>`)
    }
  })

  it('says its legend by shape and word, never by colour', () => {
    for (const words of [en, fa]) {
      expect(words.legend).toContain('●')
      expect(words.legend).toContain('○')
    }
  })
})
