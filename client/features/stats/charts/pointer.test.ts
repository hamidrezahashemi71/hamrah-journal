import { describe, expect, it } from 'vitest'

import { VEIL } from '../../day-rules/veil.ts'
import { moneyValue, nearestColumn, pairValue, stepColumn, tooltipStart } from './pointer.ts'

/**
 * **A chart says the column under the pointer — its pure half** (UX-13 item 5, the plan's §2.9–2.12; D-1154): which column,
 * which side the box goes, and each value as text. **The veil rule is HERE, a unit test** (scope-warden's cut 7): while the
 * page's money is veiled no value is money — R in its place, «نامعلوم» where the R is not known, «••••» where a figure has
 * no R. That the box follows the pointer and the keys is `e2e/stats.spec.ts`'s.
 */
const UNKNOWN = 'not known'

describe('the column', () => {
  it('nearest in x; a tie goes to the later', () => {
    expect(nearestColumn([80, 160, 240], 10)).toBe(0)
    expect(nearestColumn([80, 160, 240], 150)).toBe(1)
    expect(nearestColumn([80, 160, 240], 200)).toBe(2)
    expect(nearestColumn([80, 160, 240], 900)).toBe(2)
    expect(nearestColumn([80, 160], 120), 'halfway: the later').toBe(1)
  })

  it('← one earlier, → one later — the chart is left to right in both languages — held at the ends', () => {
    expect(stepColumn(2, 'ArrowLeft', 5)).toBe(1)
    expect(stepColumn(2, 'ArrowRight', 5)).toBe(3)
    expect(stepColumn(0, 'ArrowLeft', 5)).toBe(0)
    expect(stepColumn(4, 'ArrowRight', 5)).toBe(4)
    expect(stepColumn(2, 'Home', 5), 'no Home or End (scope-warden’s cut 2)').toBe(2)
  })

  it('the box beside the column, on the other side near the edge, never outside the frame', () => {
    expect(tooltipStart(100, 560, 200)).toBe(108)
    expect(tooltipStart(500, 560, 200)).toBe(292)
    expect(tooltipStart(150, 300, 200)).toBe(0)
    expect(tooltipStart(10, 150, 200)).toBe(0)
  })
})

describe('a value — the veil rule', () => {
  const figure = { net_minor: 12_550, r_hundredths: 30 }

  it('shown: money in money, R in R — signed, a change', () => {
    expect(pairValue(figure, 'money', 'shown', UNKNOWN)).toBe('+125.50')
    expect(pairValue({ net_minor: -3_700, r_hundredths: -100 }, 'money', 'shown', UNKNOWN)).toBe('−37.00')
    expect(pairValue(figure, 'r', 'shown', UNKNOWN)).toBe('+0.30R')
    expect(pairValue({ net_minor: 0, r_hundredths: 0 }, 'money', 'shown', UNKNOWN)).toBe('0.00')
  })

  it('veiled: R whatever the unit — never money', () => {
    expect(pairValue(figure, 'money', 'veiled', UNKNOWN)).toBe('+0.30R')
    expect(pairValue(figure, 'r', 'veiled', UNKNOWN)).toBe('+0.30R')
  })

  it('an R not known: «not known» — in R, and veiled in money: never a money fallback (MINOR 7)', () => {
    expect(pairValue({ net_minor: 12_550, r_hundredths: null }, 'r', 'shown', UNKNOWN)).toBe(UNKNOWN)
    expect(pairValue({ net_minor: 12_550, r_hundredths: null }, 'money', 'veiled', UNKNOWN)).toBe(UNKNOWN)
  })

  it('a figure with no R (the equity curve): its level unsigned, a change signed — «••••» while veiled', () => {
    expect(moneyValue(1_051_178, 'level', 'shown')).toBe('10,511.78')
    expect(moneyValue(-706, 'change', 'shown')).toBe('−7.06')
    expect(moneyValue(1_051_178, 'level', 'veiled')).toBe(VEIL)
    expect(moneyValue(-706, 'change', 'veiled')).toBe(VEIL)
  })
})
