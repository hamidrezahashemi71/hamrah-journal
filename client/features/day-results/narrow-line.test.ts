import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayResults } from '../../../shared/schemas/day-results.ts'
import { NarrowPairs } from './DayResultsLine.tsx'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { narrowOf, type Narrow } from './view.ts'

/**
 * **The narrow line in «وضعیت روز»** (DAY-STATS-1 C3, §2.3; D-1159) — static markup (D-034): his 2026-11-24 as one plain
 * faint line, «11 معامله 5 برد 6 باخت −1.42R»; each figure isolated left to right, none toned (a faint line is faint, the
 * sign carries it); no money ever; the R only when every closed trade has one; nothing on a day with no #trade.
 */
const amount = (n: number, net: number, r: number | null, rN: number) => ({
  n, sum: { net_minor: net, r_hundredths: r === null ? null : r * n, r_n: rN }, per_trade: n === 0 ? null : { net_minor: Math.trunc(net / n), r_hundredths: r, r_n: rN },
})
const NOV_24: DayResults = {
  day: '2026-11-24', currency: 'USD',
  trades: { n: 11, open_n: 0, ideas_n: 9 },
  closed: { n: 11, wins: amount(5, 30_000, 102, 5), losses: amount(6, -22_315, -109, 6), flat_n: 0, net: { net_minor: 7_685, r_hundredths: -142, r_n: 11 } },
  adherence: { yes: 5, partly: 3, no: 1, unanswered: 2 },
  best: null,
  balance: { start_minor: 992_273, end_minor: 999_958, pnl_minor: 7_685, pnl_bp: 77, moved_otherwise: true },
}
const markupOf = (narrow: Narrow, words: typeof en = en): string => renderToStaticMarkup(createElement(NarrowPairs, { narrow, words }))
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')

describe('the narrow line', () => {
  it('says the trades, W · L and the net R — in English and in Farsi', () => {
    const narrow = narrowOf(NOV_24)
    if (narrow === null) throw new Error('a day with trades has a narrow line')
    expect(text(markupOf(narrow))).toBe('Trades 11 Won 5 Lost 6 −1.42R')
    expect(text(markupOf(narrow, fa))).toBe('11 معامله 5 برد 6 باخت −1.42R')
  })

  it('isolates each figure left to right and tones none — and carries no money, whatever the day\'s balance', () => {
    const markup = markupOf(narrowOf(NOV_24) ?? { trades: 0, wins: 0, losses: 0, r: null })
    for (const figure of ['11', '5', '6', '−1.42R']) expect(markup).toContain(`<bdi dir="ltr">${figure}</bdi>`)
    expect(markup).not.toMatch(/profit|loss|data-tone|title=/)
    expect(text(markup)).not.toMatch(/USD|76\.85|9,922\.73|9,999\.58|%/)
  })

  it('leaves the R out when not every closed trade has one, and is nothing on a day with no #trade', () => {
    const partly = { ...NOV_24, closed: { ...NOV_24.closed, net: { net_minor: 7_685, r_hundredths: -100, r_n: 9 } } }
    expect(narrowOf(partly)).toEqual({ trades: 11, wins: 5, losses: 6, r: null })
    expect(text(markupOf({ trades: 11, wins: 5, losses: 6, r: null }))).toBe('Trades 11 Won 5 Lost 6')
    expect(narrowOf({ ...NOV_24, trades: { n: 0, open_n: 0, ideas_n: 0 }, closed: { ...NOV_24.closed, n: 0, net: null } })).toBeNull()
  })
})
