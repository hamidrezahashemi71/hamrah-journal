import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Language } from '../../../app/language.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { RiskDefaultNote } from './RiskNotices.tsx'

/**
 * **«پیش‌فرض نماد»** (RISK-FRAME-1, D-1207; FARSI §177 row 7, approved; law P2) — static markup (D-034): said while the percent
 * is the symbol's frame, nothing otherwise, and nothing focusable.
 */
const html = (shown: boolean, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(RiskDefaultNote, { shown })))

describe('the risk % source label', () => {
  it('says where the percent came from, in both languages, as text only', () => {
    expect(html(true)).toContain('پیش‌فرض نماد')
    expect(html(true, 'en')).toContain('Symbol default')
    expect(html(true)).toContain('data-source="symbol-default"')
    expect(html(true)).not.toMatch(/<button|tabindex/)
  })

  it('says nothing while the percent is not the symbol’s', () => {
    expect(html(false)).toBe('')
  })
})
