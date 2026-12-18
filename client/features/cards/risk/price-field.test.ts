import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Language } from '../../../app/language.ts'
import { LanguageContext, wordsFor } from '../../../app/locale/useWords.ts'
import { tooPreciseSaid } from './livePrecision.ts'
import { RISK_WORDS } from './locale/index.ts'
import { PriceField } from './RiskFields.tsx'

/**
 * **The price box says a figure finer than the symbol at once** (FAST-PLAN-1, D-1212; static markup, D-034) — on every form that
 * draws it, since it is one component. Red-proofed against this file alone: the live line dropped; the live line said for any
 * unreadable text; trailing zeros refused.
 */
const ONE_DECIMAL = 10
const box = (value: string, language: Language, priceScale: number | null = ONE_DECIMAL, error?: string): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(PriceField, { label: 'Entry', value, priceScale, onChange: () => undefined, ...(error === undefined ? {} : { error }) })))

describe('the price box', () => {
  it('a non-zero digit beyond the symbol’s decimals: refused under the box, in the save’s own words', () => {
    for (const language of ['en', 'fa'] as const) {
      const said = wordsFor(RISK_WORDS, language).refuse.price('6942.65', ONE_DECIMAL)
      expect(said).not.toBeNull()
      expect(box('6942.65', language)).toContain(said ?? 'nothing')
      expect(box('6942.65', language)).toContain('aria-invalid="true"')
    }
  })

  it('trailing zeros are the same price, and a half-typed figure is someone typing: nothing is said', () => {
    const { refuse } = wordsFor(RISK_WORDS, 'en')
    for (const text of ['6942.60', '6942.6', '6942.', '6942', '', '44o8', '.']) {
      expect(tooPreciseSaid(text, ONE_DECIMAL, refuse), text).toBeUndefined()
      expect(box(text, 'en'), text).not.toContain('aria-invalid="true"')
    }
  })

  it('the save’s own refusal stands over the live one, and no symbol says nothing', () => {
    expect(box('6942.65', 'en', ONE_DECIMAL, 'The stop is on the wrong side')).toContain('The stop is on the wrong side')
    expect(tooPreciseSaid('6942.65', null, wordsFor(RISK_WORDS, 'en').refuse)).toBeUndefined()
  })
})
