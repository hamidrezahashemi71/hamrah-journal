import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayCaption } from './DayCaption.tsx'

/**
 * **The date's row and its far end** (UX-11 item 20, D-1081; no DOM layer here, D-034): the date's own paragraph holds the
 * date and nothing else — `e2e/column.spec.ts` finds it by an anchored pattern — and the end place, where today's
 * «آیین پیش‌بازار» line is portalled, sits beside it in the same row, empty in the markup.
 *
 * Red-proof, against this file alone: the end place drawn inside the date's `<p>` — "holds the date and nothing else"
 * failed.
 *
 * The simulator's veil is a store read with no server snapshot, so it is stood in for here: his journal never veils.
 */
vi.mock('../sim/dateVeil.ts', () => ({ useDateVeil: () => null }))

const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayCaption, { day: '2026-11-10' })))

describe('the day’s caption', () => {
  it('holds the date and nothing else in its paragraph', () => {
    const paragraph = /<p[^>]*>([\s\S]*?)<\/p>/.exec(markup)?.[1] ?? ''
    expect(paragraph).not.toContain('data-caption-end')
    expect(paragraph.replace(/<[^>]+>/g, '')).toMatch(/^\d{1,2} [A-Z][a-z]{2} · \S+ \S+$/)
  })

  it('keeps an empty end place beside it, in the same row', () => {
    expect(markup).toMatch(/<\/p><div[^>]*data-caption-end="true"[^>]*><\/div><\/div>/)
  })
})
