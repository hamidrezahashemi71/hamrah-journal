import { describe, expect, it } from 'vitest'

import { block, expectancy, html, REPORT, rWithoutMoney, text } from './stats-fixture.ts'

/**
 * **The expectancy tile's second line — a risk typed afterwards, kept apart** (PLAYS-1C, D-1003; his PLAYS-1B Q2: the
 * tile's own figure — money · R, the interval, n, «نمونه کم است» under 20). Drawn under the tile's figure, never in it:
 * the first figure is the report's `expectancy` as it was; the second its own `typed_later`. With none typed, no line.
 * And beside «R نامعلوم», the way to «تکمیل داده‌ها» with the page's account and range.
 *
 * Red-proofs, each against this file alone: the line drawn with no money (R5); the line drawn when none was typed.
 */
const tileOf = (markup: string): string => markup.match(/<li[^>]*data-cell="expectancy"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? ''
const TYPED = { ...REPORT, typed_later: expectancy(3, -350, 3, -95, -120, -70) }

describe('the typed-later line', () => {
  it('draws the tile’s own figure over those trades, under the expectancy — money first, the interval, n, the small-sample mark', () => {
    const tile = tileOf(html(TYPED))
    expect(text(tile)).toBe(
      'Expectancy per trade+0.98 USD·+0.23R95% confidence interval −0.18R to +0.64Rn 12 · with an R 11R unknown: 1small sampleComplete the data'
      + 'Risk typed afterwards:−3.50 USD·−0.95R95% confidence interval −1.20R to −0.70Rn 3 · with an R 3small sample',
    )
    expect(tile.match(/data-expectancy/g)).toHaveLength(2) // two figures, side by side in one tile — never one sum
    expect(rWithoutMoney(html(TYPED))).toEqual([])
    expect(text(block('kpi', html(TYPED, 'fa')))).toContain('ریسک بعداً واردشده:')
  })

  it('draws no line when none was typed, and the way to «تکمیل داده‌ها» with the page’s account and range', () => {
    const tile = tileOf(html())
    expect(tile).not.toContain('data-typed-later')
    expect(tile).toContain(`href="#/complete?account=${REPORT.account_id}&amp;from=${REPORT.from}&amp;to=${REPORT.to}"`)
  })
})
