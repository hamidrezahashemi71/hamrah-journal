import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { CardShell } from './CardShell.tsx'
import type { CardFold } from './cardShellTypes.ts'

/**
 * **«فشرده» — every card one row** (UX-11 item 15, D-1064; no DOM layer, D-034): the time, the kind and the kind's one
 * figure, with the row's controls — never the meta, the tags, the ★, the summary, the second clock or date, or the rail.
 * Folded and open draw what they drew. Red-proof, this file alone: the shell drawing `meta` whatever the density (the
 * first case red); the summary shown for anything not open (the second red).
 */
const KIND = { id: 'RESULT', name: 'Result', accent: 'kind-result' } as const

function row(shown: CardFold['shown'], moved?: ReactNode): string {
  return renderToStaticMarkup(createElement(CardShell, {
    kind: KIND,
    sign: createElement('span', { 'data-test-sign': '' }),
    time: '16:04',
    stamp: createElement('span', { 'data-test-stamp': '' }, '15:34 broker'),
    dateNote: 'Nov 21',
    meta: createElement('span', { 'data-test-meta': '' }, 'M5'),
    amount: createElement('span', { 'data-test-amount': '' }, '+125.50'),
    balance: createElement('span', { 'data-test-balance': '' }, '10,125.50'),
    marks: { star: createElement('span', { 'data-test-star': '' }), chips: createElement('span', { 'data-test-chips': '' }), menu: null, moved },
    fold: { shown, onOpenChange: () => undefined, summary: createElement('p', { 'data-test-summary': '' }, 'Closed at target'), label: 'Unfold card' },
    children: createElement('p', { 'data-test-body': '' }, 'The words'),
  }))
}

describe('the three densities of a row', () => {
  it('compact: the time, the kind and its one figure — nothing else of the header, no rail', () => {
    const markup = row('compact')
    expect(markup).toContain('data-density="compact"')
    for (const kept of ['16:04', 'data-card-chip="RESULT"', 'data-test-amount', 'aria-label="Unfold card"']) expect(markup).toContain(kept)
    for (const gone of ['data-test-meta', 'data-test-chips', 'data-test-star', 'data-test-summary', 'data-test-stamp', 'Nov 21', 'data-test-balance']) {
      expect(markup, `${gone} is not drawn in compact`).not.toContain(gone)
    }
  })

  it('folded: the header and its summary, as before', () => {
    const markup = row('folded')
    expect(markup).not.toContain('data-density')
    for (const kept of ['data-test-meta', 'data-test-chips', 'data-test-star', 'data-test-summary', 'data-test-stamp', 'Nov 21', 'data-test-balance']) expect(markup).toContain(kept)
  })

  it('every density: the kind\'s sign inside its chip, right after the name — where the actions never reach (UX-13 item 3, D-1165)', () => {
    for (const shown of ['compact', 'folded', 'open'] as const) {
      expect(row(shown), shown).toContain('<bdi dir="auto">Result</bdi><span data-test-sign=""></span>')
    }
  })

  it('every density: a moved card\'s mark right after its time; with none, the time stands alone in its column (FEED-MOVE-1, D-1184)', () => {
    for (const shown of ['compact', 'folded', 'open'] as const) {
      expect(row(shown, createElement('i', { 'data-test-moved': '' })), shown).toMatch(/<div class="[^"]+"><span class="[^"]+"><time [^>]*>16:04<\/time><i data-test-moved=""><\/i><\/span>/)
      expect(row(shown), shown).toMatch(/<div class="[^"]+"><time [^>]*>16:04<\/time>/)
    }
  })

  it('open: the whole card, and no summary', () => {
    const markup = row('open')
    expect(markup).toContain('data-test-body')
    expect(markup).not.toContain('data-test-summary')
    expect(markup).not.toContain('data-density')
  })
})
