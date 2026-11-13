import { describe, expect, it } from 'vitest'

import type { RollingPoint } from '../../../shared/schemas/stats-expectancy.ts'
import { block, expectancy, html, pair, REPORT, rWithoutMoney, text } from './stats-fixture.ts'
import { isSmallSample, unitOf } from './unit.ts'

/**
 * **STATS-1C's blocks as drawn** (D-986) — group A: the expectancy never bare (its interval, n, «R نامعلوم», «نمونه کم
 * است» below 20 with the figure kept), average win and loss with their ratio, the rolling lines in dollars first, and
 * every play with the two rows that have none. Red-proofs, each against this file alone: the mark drawn at 20; the
 * interval dropped; the never-tagged row's words lost; the chart opened in R.
 */
const point = (k: number, net: number, r: number | null): RollingPoint => ({ k, day: `2026-10-${String(10 + Math.floor(k / 5)).padStart(2, '0')}`, mean: pair(net, r, 20) })

describe('the expectancy, never a bare mean (A1, A2)', () => {
  it('draws the mean in money then R, its 95% interval, n, «R نامعلوم» and «نمونه کم است» below 20', () => {
    const tile = text(html().match(/<li[^>]*data-cell="expectancy"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')
    expect(tile).toBe('Expectancy per trade+0.98 USD·+0.23R95% interval −0.18R to +0.64Rn 12 · with an R 11R unknown: 1small sample')
    const fa = text(block('expectancy', html(REPORT, 'fa')))
    expect(fa).toContain('بازهٔ 95%: −0.18R تا +0.64R')
    expect(fa).toContain('R نامعلوم: 1')
    expect(fa).toContain('نمونه کم است')
  })

  it('marks below the minimum n and not at it — the R by its own n, the money by n when no trade has an R', () => {
    expect(isSmallSample({ n: 19, r_n: 19 })).toBe(true)
    expect(isSmallSample({ n: 20, r_n: 20 })).toBe(false)
    expect(isSmallSample({ n: 25, r_n: 19 })).toBe(true)
    expect(isSmallSample({ n: 20, r_n: 0 })).toBe(false)
    const twenty = html({ ...REPORT, expectancy: expectancy(20, 98, 20, 23, -18, 64) })
    expect(text(block('expectancy', twenty))).not.toContain('small sample')
    expect(text(block('expectancy', twenty))).toContain('−0.18R to +0.64R')
  })

  it('draws the average win and loss in money then R, their ratio in both, and a net of exactly 0 apart', () => {
    const tile = text(html().match(/<li[^>]*data-cell="win-loss"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')
    expect(tile).toBe('Average win · average lossAverage win: +3.93 USD·+0.83R n 6Average loss: −2.35 USD·−0.60R n 5Ratio 1.67 · in R 1.39Net exactly 0: 1')
  })
})

describe('by play (A4)', () => {
  it('has a row per setup, his «بدون ستاپ» and the never-tagged in the review form’s own words', () => {
    const rows = [...html().matchAll(/<tr[^>]*data-play="([^"]*)"[^>]*>([\s\S]*?)<\/tr>/g)].map((match) =>
      [...(match[2] ?? '').matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => text(cell[1] ?? '')))
    expect(rows[0]).toEqual(['SP2L v1.0', '7', '57.14%', '+2.14 USD·+0.43R95% interval −0.10R to +0.96Rn 7 · with an R 7small sample', '+15.00 USD·+3.00R'])
    expect(rows[1]?.slice(0, 3)).toEqual(['No setup (discretionary)', '1', '0.00%'])
    expect(rows[2]?.slice(0, 3)).toEqual(['Not tagged', '4', '50.00%'])
    expect(rows[2]?.[3]).toContain('R unknown: 1')
    const fa = text(block('plays', html(REPORT, 'fa')))
    expect(fa).toContain('بدون ستاپ (به تشخیص خودم)')
    expect(fa).toContain('انتخاب نشده')
  })
})

describe('rolling expectancy (A3)', () => {
  it('says how many trades it is drawn from until the shorter window is full', () => {
    expect(text(block('rolling'))).toBe('Expectancy over timeDrawn from 20 closed trades — 12 so far.')
  })

  it('opens in dollars unless R was chosen in this browser (his Q1)', () => {
    expect(unitOf(null)).toBe('money')
    expect(unitOf('r')).toBe('r')
    expect(unitOf('money')).toBe('money')
    expect(unitOf('R')).toBe('money')
  })

  it('opens in dollars, left to right in both languages, each line named with its latest figure in money and R', () => {
    const w20 = [point(20, 150, 30), point(21, 90, 20), point(22, -40, null)]
    const report = { ...REPORT, rolling: { w20, w50: [] } }
    const fa = html(report, 'fa')
    expect(fa).toMatch(/<div[^>]*dir="ltr"[^>]*data-chart-ltr/)
    expect(block('rolling', fa)).toMatch(/data-chips="stats-unit"[^>]*data-value="money"/)
    const en = text(block('rolling', html(report)))
    expect(en).toContain('Last 20 trades · latest −0.40 USD·no R')
    expect(en).toMatch(/^Expectancy over timeUSDR/) // the chips: the account's money, then R
    expect(en).toContain('1.500.00-0.40USD') // the y-axis in money, zero in view, and its unit
    expect(rWithoutMoney(html(report))).toEqual([])
  })
})
