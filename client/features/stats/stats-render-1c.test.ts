import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { RollingPoint } from '../../../shared/schemas/stats-expectancy.ts'
import FA from './locale/fa.ts'
import { block, expectancy, html, pair, REPORT, rWithoutMoney, text } from './stats-fixture.ts'
import { isSmallSample, unitOf } from './unit.ts'

/**
 * **STATS-1C's blocks as drawn** (D-986, D-987) — group A: the expectancy never bare (its interval, n, «R نامعلوم», «نمونه
 * کم است» below 20 with the figure kept), average win and loss with their ratio, the rolling lines in dollars first, and
 * every play with the two rows that have none; group B: the KPI row on top with the drawdown bars, the outcome split as
 * a bar, the daily P&L, the trade table. Red-proofs, each against this file alone: the mark drawn at 20; the interval
 * dropped; the never-tagged row's words lost; the chart opened in R; two neighbouring blocks in one tone; the bound's ≤
 * lost; the table in close order.
 */
const point = (k: number, net: number, r: number | null): RollingPoint => ({ k, day: `2026-10-${String(10 + Math.floor(k / 5)).padStart(2, '0')}`, mean: pair(net, r, 20) })

describe('the expectancy, never a bare mean (A1, A2)', () => {
  it('draws the mean in money then R, its 95% interval, n, «R نامعلوم» and «نمونه کم است» below 20', () => {
    const tile = text(html().match(/<li[^>]*data-cell="expectancy"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')
    // …and, since PLAYS-1C, the way to «تکمیل داده‌ها» beside «R unknown» (D-1003).
    expect(tile).toBe('Expectancy per trade+0.98 USD·+0.23R95% confidence interval −0.18R to +0.64Rn 12 · with an R 11R unknown: 1small sampleComplete the data')
    const fa = text(block('kpi', html(REPORT, 'fa')))
    expect(fa).toContain('بازهٔ اطمینان 95%: −0.18R تا +0.64R')
    expect(fa).toContain('R نامعلوم: 1')
    expect(fa).toContain('نمونه کم است')
  })

  it('marks below the minimum n and not at it — the R by its own n, the money by n when no trade has an R', () => {
    expect(isSmallSample({ n: 19, r_n: 19 })).toBe(true)
    expect(isSmallSample({ n: 20, r_n: 20 })).toBe(false)
    expect(isSmallSample({ n: 25, r_n: 19 })).toBe(true)
    expect(isSmallSample({ n: 20, r_n: 0 })).toBe(false)
    const twenty = html({ ...REPORT, expectancy: expectancy(20, 98, 20, 23, -18, 64) })
    expect(text(block('kpi', twenty))).not.toContain('small sample')
    expect(text(block('kpi', twenty))).toContain('−0.18R to +0.64R')
  })

  it('draws the average win and loss in money then R, their ratio in both, and a net of exactly 0 apart', () => {
    const tile = text(html().match(/<li[^>]*data-cell="win-loss"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')
    expect(tile).toBe('Average win · average lossAverage win: +3.93 USD·+0.83R n 6Average loss: −2.35 USD·−0.60R n 5Ratio 1.67 · in R 1.39Net exactly 0: 1')
  })
})

describe('by play (A4)', () => {
  it('has a row per play by name, «Main» (HOUG-1, D-1026) and the never-tagged in the review form’s own words (PLAY-1A, D-991)', () => {
    const rows = [...html().matchAll(/<tr[^>]*data-play="([^"]*)"[^>]*>([\s\S]*?)<\/tr>/g)].map((match) =>
      [...(match[2] ?? '').matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => text(cell[1] ?? '')))
    expect(rows[0]).toEqual(['SP2L', '7', '57.14%', '+2.14 USD·+0.43R95% confidence interval −0.10R to +0.96Rn 7 · with an R 7small sample', '+15.00 USD·+3.00R'])
    expect(rows[1]?.slice(0, 3)).toEqual(['Main', '1', '0.00%'])
    // PLAYS-1B (D-996): the never-tagged row — and no other, rows 0 and 1 above are whole — links to «تکمیل داده‌ها».
    expect(rows[2]?.slice(0, 3)).toEqual(['Not taggedComplete the data', '4', '50.00%'])
    expect(rows[2]?.[3]).toContain('R unknown: 1')
    const fa = text(block('plays', html(REPORT, 'fa')))
    expect(fa).toContain('Main')
    expect(fa).not.toContain('بدون ستاپ')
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
    expect(block('rolling', fa)).toMatch(/data-chips="stats-unit-rolling"[^>]*data-value="money"/)
    const en = text(block('rolling', html(report)))
    expect(en).toContain('Last 20 trades · latest −0.40 USD·no R')
    expect(en).toMatch(/^Expectancy over timeUSDR/) // the chips: the account's money, then R
    expect(en).toContain('1.500.00-0.40USD') // the y-axis in money, zero in view, and its unit
    expect(rWithoutMoney(html(report))).toEqual([])
  })
})

describe('the KPI row (B1)', () => {
  it('is the page’s top: win rate, trades, expectancy, average win and loss, the two drawdowns — in that order', () => {
    const cells = [...block('kpi').matchAll(/<li[^>]*data-cell="([^"]+)"/g)].map((match) => match[1])
    expect(cells).toEqual(['win-rate', 'trades', 'expectancy', 'win-loss', 'cap-daily', 'cap-total'])
    expect(text(html().match(/<li[^>]*data-cell="win-rate"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')).toBe('Win rate50.00%50.00% (6 of 12)')
    expect(text(html().match(/<li[^>]*data-cell="trades"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')).toBe('Trades12 closed · 1 open')
  })

  it('draws a drawdown as what the worst measured day used of the cap — ≤ on a bound — its day, its bar, and the days not measured', () => {
    const daily = html().match(/<li[^>]*data-cell="cap-daily"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? ''
    expect(text(daily)).toBe('Daily drawdown≤ 80.00 USD of 500.00 USD (16.00%)worst day 2026-10-21days not measured: 1')
    expect(daily).toMatch(/data-cap-meter="1600"[^>]*><span[^>]*style="inline-size:16%"/)
    expect(daily).toMatch(/dir="ltr"[^>]*aria-hidden="true"[^>]*data-cap-meter/)
    expect(text(html().match(/<li[^>]*data-cell="cap-total"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')).toBe('Total drawdownoff')
    const trailing = html({ ...REPORT, caps: { ...REPORT.caps, total: { state: 'trailing', limit_bp: 1200 } } })
    expect(text(trailing.match(/<li[^>]*data-cell="cap-total"[^>]*>([\s\S]*?)<\/li>/)?.[1] ?? '')).toBe('Total drawdownof the balance peak — not measured here')
    const fa = text(block('kpi', html(REPORT, 'fa')))
    expect(fa).toContain('≤ 80.00 USD از 500.00 USD (16.00%)')
    expect(fa).toContain('اندازه‌گیری نشده: 1 روز')
  })

  it('agrees with the curve in trailing mode: the legend names R31 in the tile’s own words, and no R31 line is drawn (D-990)', () => {
    // The server gives a trailing day no floor (`equity.ts`); the legend says why, in the words the tile says it.
    const points = REPORT.equity.points.map((point) => ({ ...point, r31_floor_minor: null }))
    const trailing = html({ ...REPORT, caps: { ...REPORT.caps, total: { state: 'trailing', limit_bp: 1200 } }, equity: { ...REPORT.equity, points } })
    const chart = trailing.split('data-equity-chart')[1] ?? ''
    expect(text(chart.match(/<li data-legend="r31-trailing">([\s\S]*?)<\/li>/)?.[1] ?? '')).toBe('Total limit (R31): of the balance peak — not measured here')
    expect(chart).not.toMatch(/<polyline[^>]*class="[^"]*r31/)
    // Static: the line is drawn and no such words are said.
    const statics = html().split('data-equity-chart')[1] ?? ''
    expect(statics).toMatch(/<polyline[^>]*class="[^"]*r31/)
    expect(statics).not.toContain('data-legend="r31-trailing"')
  })
})

describe('the outcome split (B3)', () => {
  it('says the KPI row’s win rate, then one bar in the fixed order — neighbours alternating — with its legend in words', () => {
    const outcomes = block('outcomes')
    expect(text(outcomes)).toContain('Win rate 50.00% (6 of 12)')
    const blocks = [...outcomes.matchAll(/<span class="([^"]+)" style="flex-grow:(\d+)" data-part="([^"]+)">(\d*)<\/span>/g)].map((match) => [match[3], match[2], match[4]])
    expect(blocks).toEqual([['win', '5', '5'], ['loss', '4', '4'], ['breakeven', '1', '1'], ['early_exit', '1', '1'], ['outside_plan', '1', '1']])
    const tones = [...outcomes.matchAll(/<span class="[^"]*?(light|mid)[^"]*" style/g)].map((match) => match[1])
    expect(tones).toEqual(['light', 'mid', 'light', 'mid', 'light'])
    const legend = [...outcomes.matchAll(/<li data-part="([^"]+)">([\s\S]*?)<\/li>/g)].map((match) => text(match[2] ?? ''))
    expect(legend).toEqual(['Win 5 · 41.67%', 'Loss 4 · 33.33%', 'Breakeven 1 · 8.33%', 'Exit before target 1 · 8.33%', 'Outside plan 1 · 8.33%'])
    expect(outcomes).toMatch(/dir="ltr"[^>]*data-chart-ltr/)
  })

  it('draws no block for a part with none, keeps the alternation over the blocks drawn, and prints no count on a block under 8%', () => {
    const parts = [{ part: 'win', n: 23, share_bp: 9200 }, { part: 'loss', n: 1, share_bp: 400 }, { part: 'breakeven', n: 1, share_bp: 400 }, { part: 'early_exit', n: 0, share_bp: 0 }, { part: 'outside_plan', n: 0, share_bp: 0 }] as const
    const outcomes = block('outcomes', html({ ...REPORT, outcomes: { n: 25, parts: [...parts] } }))
    const blocks = [...outcomes.matchAll(/<span class="[^"]*?(light|mid)[^"]*" style="flex-grow:\d+" data-part="([^"]+)">(\d*)<\/span>/g)].map((match) => [match[2], match[1], match[3]])
    expect(blocks).toEqual([['win', 'light', '23'], ['loss', 'mid', ''], ['breakeven', 'light', '']])
    expect(text(outcomes)).toContain('Exit before target 0 · 0.00%')
    expect(text(block('outcomes', html(REPORT, 'fa')))).toContain('سربه‌سر 1 · 8.33%')
  })
})

describe('daily P&L (B2)', () => {
  it('opens in dollars, left to right, the bars and the running total named — the period’s total in money and R', () => {
    const daily = block('daily', html(REPORT, 'fa'))
    expect(daily).toMatch(/data-chips="stats-unit-daily"[^>]*data-value="money"/)
    expect(daily).toMatch(/<div[^>]*dir="ltr"[^>]*data-chart-ltr/)
    expect([...daily.matchAll(/data-bar="([^"]+)"/g)].map((match) => match[1])).toEqual(['2026-10-20', '2026-10-22'])
    expect(text(block('daily'))).toContain('Running total · period total +11.78 USD·+2.50R')
  })
})

describe('the trade table (B4)', () => {
  it('lists the closed trades as given, newest first — «طبق پلن» in the review form’s words, the R:R as a ratio', () => {
    const rows = [...block('trades').matchAll(/<tr data-trade="[^"]+">([\s\S]*?)<\/tr>/g)].map((match) =>
      [...(match[1] ?? '').matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => text(cell[1] ?? '')))
    expect(rows).toEqual([
      ['2026-10-22 10:42', 'XAUUSD', 'Buy', 'SP2L v1.0', '4024.58', '4020.00', '4033.74', '+9.42 USD·+2.00R', '-0.12 USD', '-0.70 USD', 'Yes', '2.00'],
      ['2026-10-20 09:00', 'none', 'none', 'Not tagged', 'none', 'none', 'none', '−4.71 USD·no R', 'none', 'none', 'Not answered', 'none'],
    ])
    expect(text(block('trades'))).toContain('Closed trades (2)')
    const fa = text(block('trades', html(REPORT, 'fa')))
    for (const word of ['طبق پلن', 'R:R هدف', 'بله', 'پاسخ داده نشده']) expect(fa).toContain(word)
  })
})

/**
 * **In Farsi, every figure of a sentence isolated left to right** (BIDI-1, D-1157; GUARD-BOX-1_PLAN §1.4 row 10): in a
 * right-to-left line a figure after a Farsi word is read as Arabic digits — its % leaves for the left, a minus its figure.
 * Each sentence's words are what they were; each figure stands in its own `bdi`. Red-proof: an interval's figures bare.
 */
describe('in Farsi, every figure of a sentence isolated left to right (BIDI-1, D-1157)', () => {
  const drawn = (node: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node))
  const isolated = (figure: string): string => `<bdi dir="ltr">${figure}</bdi>`

  it.each([
    ['the profit factor', FA.equity.profitFactor('1.85', 12), 'ضریب سود 1.85 (n 12)', ['1.85']],
    ['the largest fall, of the peak', FA.equity.ofPeak('9.78%', 4), '9.78% از سقف · 4 معامله', ['9.78%']],
    ['the move captured', FA.capture.median('40.00%', 5), 'میانهٔ ضبط: 40.00% (n 5)', ['40.00%']],
    ['the expectancy’s interval, signed', FA.expectancy.interval('−0.18R', '+0.64R'), 'بازهٔ اطمینان 95%: −0.18R تا +0.64R', ['95%', '−0.18R', '+0.64R']],
    ['the win–loss ratio', FA.expectancy.ratio('1.67', '1.39'), 'نسبت 1.67 · به R 1.39', ['1.67', '1.39']],
    ['the KPI win rate', FA.kpi.winRateValue('45.00%', 9, 20), '45.00% (9 از 20)', ['45.00%']],
    ['a cap used', FA.kpi.used(true, '120.00 USD', '1,000.00 USD', '12.00%'), '≤ 120.00 USD از 1,000.00 USD (12.00%)', ['≤ 120.00 USD', '1,000.00 USD', '12.00%']],
    ['the outcomes’ win rate', FA.outcomes.winRate('45.00%', 9, 20), 'نرخ برد 45.00% (9 از 20)', ['45.00%']],
    ['an outcome’s count and share, beside its name in the legend', FA.outcomes.count(9, '45.00%'), '9 · 45.00%', ['45.00%']],
  ] as const)('%s', (_place, node, words, figures) => {
    const markup = drawn(node)
    expect(markup.replace(/<[^>]+>/g, '')).toBe(words) // the words unchanged
    for (const figure of figures) expect(markup).toContain(isolated(figure))
  })

  it('the outcome bar’s spoken name keeps each share isolated, as two marks (an attribute takes no element)', () => {
    const bar = /<div[^>]*data-chart-ltr[^>]*aria-label="([^"]*)"/.exec(block('outcomes', html(REPORT, 'fa')))?.[1] ?? ''
    expect(bar).toMatch(/\u2066\d+\.\d{2}%\u2069/)
  })
})
