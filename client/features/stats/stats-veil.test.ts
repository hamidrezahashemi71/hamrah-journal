import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { RollingPoint } from '../../../shared/schemas/stats-expectancy.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { localDay } from '../../../shared/time.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, PageMoneyContext, type DayRulesState } from '../day-rules/dayRules.ts'
import { VEIL } from '../day-rules/veil.ts'
import { MoneyR } from './MoneyR.tsx'
import { amount, block, expectancy, pair, REPORT, text } from './stats-fixture.ts'
import { StatsMoneyScope, useStatsMoney } from './statsMoney.tsx'
import { StatsBody } from './StatsPage.tsx'

/**
 * **«آمار» while the balance is hidden: no money anywhere but the trade table's past rows** (STATS-HIDE-1, D-1150; found by
 * UX-13's plan, accepted by the owner 2026-11-26 10:56). Before it, only the trade table read the veil (D-1018): the KPI
 * tiles, the three charts' axes and legends and every other block drew money whatever his switch said. Each place of the
 * list (markers a–l; m, the shadow signals' table, is `signals/shadow-table.test.ts`'s) draws money while the balance is
 * shown and none while it is hidden — R where the figure has one (`MoneyR` keeps it), the two charts with an R in R, the
 * equity curve's axis «••••». The rule is the page's own account's `veiled()` — the balance itself (D-1142 fails closed,
 * D-1144 its own account) — the plan's §2.11, so axes, legends, blocks and the tooltips to come agree. The page under the
 * rules as `AccountRules` lends them (static markup, D-034). Written before the fix: RED.
 */
const TODAY = localDay()
const point = (k: number, net: number, r: number | null): RollingPoint => ({ k, day: `2026-10-${String(10 + Math.floor(k / 5)).padStart(2, '0')}`, mean: pair(net, r, 20) })

/** Every block with money in it: the rolling lines drawn, a typed-later line, both caps measured, a mistake over five. */
const FULL: StatsReport = {
  ...REPORT,
  rolling: { w20: [point(20, 150, 30), point(21, 90, 20), point(22, -40, null)], w50: [point(50, 120, 25)] },
  typed_later: expectancy(3, 120, 3, 40, null, null),
  mistakes: REPORT.mistakes.map((row) => (row.tag === 'PRE_SPEND' ? { ...row, amount: amount(5, -900, -200) } : row)),
  caps: { ...REPORT.caps, total: { state: 'measured', limit_bp: 1000, day: '2026-10-21', used_minor: 12_000, cap_minor: 100_000, used_bp: 1200, bound: false, measured_n: 2, unmeasured_n: 0 } },
}

/** The day rules of `accountId`, read: its balance shown or hidden today. */
const rulesOf = (balance: 'shown' | 'hidden', accountId = FULL.account_id, over: Partial<DayRulesState> = {}): DayRulesState => ({
  accountId, status: 'ready', today: { day: TODAY, balance_shown: balance === 'shown' } as DayRulesToday,
  unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined, ...over,
})
const page = (rules: DayRulesState): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayRulesContext, { value: rules }, createElement(StatsBody, { report: FULL }))))

// Each page drawn once, here: a render of the whole page is slow, and a test's own time is bounded (5 s under load).
const shown = page(rulesOf('shown'))
const hidden = page(rulesOf('hidden'))
const looked = page(rulesOf('hidden', FULL.account_id, { revealed: new Set([`${FULL.account_id}:${TODAY}`]) }))
const hiddenBy = [
  page(rulesOf('shown', 'another-account')),
  page(rulesOf('shown', FULL.account_id, { status: 'loading', today: null })),
  page(rulesOf('shown', FULL.account_id, { status: 'failed', today: null })),
]

/** A chart's y labels: its `<text>`s that are not a date on the x axis — the ticks and the unit. */
const yLabels = (markup: string): string[] => [...markup.matchAll(/<text\b(?![^>]*data-x-tick)[^>]*>([^<]*)<\/text>/g)].map((match) => match[1] ?? '')
/** A figure with its currency (`Money`, a cap tile's words), or a chart's y label in money — never an R or a date. */
const moneyIn = (markup: string): string[] => [
  ...[...text(markup).matchAll(/\d[\d,]*\.\d{2}\s*USD/g)].map((match) => match[0]),
  ...yLabels(markup).filter((label) => /^[-−]?[\d,]+\.\d{2}$/.test(label)),
]
const cell = (name: string) => (markup: string): string => new RegExp(`<li[^>]*data-cell="${name}"[^>]*>([\\s\\S]*?)</li>`).exec(markup)?.[1] ?? ''
const equityChart = (markup: string): string => /<figure[^>]*data-equity-chart[\s\S]*?<\/figure>/.exec(markup)?.[0] ?? ''
const section = (id: string) => (markup: string): string => block(id, markup)

const PLACES: readonly (readonly [string, (markup: string) => string])[] = [
  ['a — the daily cap tile', cell('cap-daily')],
  ['a — the total cap tile', cell('cap-total')],
  ['b — the expectancy tile and its typed-later line', cell('expectancy')],
  ['c — the average win and loss', cell('win-loss')],
  ['d — expectancy over time: its axis and its legend', section('rolling')],
  ['e — the equity curve’s axis', equityChart],
  ['f — the largest fall', cell('drawdown')],
  ['f — the losing streak', cell('streak')],
  ['f — the worst day', cell('worst-day')],
  ['g — the daily P&L: its axis and its total', section('daily')],
  ['h — what works', section('works')],
  ['h — what it costs', section('costs')],
  ['h — the mistakes', section('mistakes')],
  ['i — the plays', section('plays')],
  ['j — the 2×2', section('jeff-2x2')],
  ['k — the mechanical player and me', section('mechanical-vs-me')],
  ['l — the breakouts', section('breakout-anticipation')],
  ['l — the move captured', section('move-capture')],
]

describe('«آمار» with the balance hidden', () => {
  it.each(PLACES)('%s: money while shown, none while hidden', (_place, of) => {
    expect(moneyIn(of(shown)).length).toBeGreaterThan(0)
    expect(moneyIn(of(hidden))).toEqual([])
  })

  it('keeps every R beside its «••••» — a figure with an R still shows its R', () => {
    const outsideTrades = hidden.replace(block('trades', hidden), '')
    const figures = [...outsideTrades.matchAll(/data-money-r[^>]*>([\s\S]*?<\/bdi>)<\/span>/g)].map((match) => text(match[1] ?? ''))
    expect(figures.length).toBeGreaterThan(10)
    for (const figure of figures) expect(figure).toMatch(new RegExp(`^${VEIL}·([+−]?\\d+\\.\\d{2}R|no R)$`))
  })

  it('draws the two charts with an R in R, their chips held there; the equity curve’s axis «••••», no currency', () => {
    for (const id of ['rolling', 'daily']) {
      const markup = block(id, hidden)
      expect(markup).toMatch(new RegExp(`data-chips="stats-unit-${id}" data-value="r"`))
      expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>USD<\/button>/)
      expect(yLabels(markup).length).toBeGreaterThan(1)
      for (const label of yLabels(markup)) expect(label).toMatch(/^(R|[+−]?\d+\.\d{2}R)$/)
    }
    const equity = equityChart(hidden)
    expect(yLabels(equity).length).toBeGreaterThan(1)
    for (const label of yLabels(equity)) expect(label).toBe(VEIL)
    expect(equity).toContain('data-equity-chart') // the curve's shape stays: a fall still reads as a fall
  })

  it('nowhere else on the page, in its words or its attributes — but the two chips’ own «USD»', () => {
    // The review's M1: a list of places misses a place not on it, and `text()` drops attributes — so the whole page is swept.
    const outsideTrades = hidden.replace(block('trades', hidden), '')
    expect(text(outsideTrades).match(/USD/g)).toEqual(['USD', 'USD'])
    const GEOMETRY = new Set(['points', 'd', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'width', 'height', 'viewBox'])
    const attributes = [...outsideTrades.matchAll(/\s([\w-]+)="([^"]*)"/g)].filter((match) => !GEOMETRY.has(match[1] ?? '')).map((match) => `${match[1] ?? ''}=${match[2] ?? ''}`)
    expect(attributes.length).toBeGreaterThan(100)
    // An R and a % are not money (the segment bar's name holds the outcomes' shares).
    expect(attributes.filter((one) => /USD|\d\.\d{2}(?![\dR%])/.test(one))).toEqual([])
  })

  it('leaves the trade table as D-1018 rules it, row by row: a past day’s money stays', () => {
    expect(text(block('trades', hidden))).toContain('+9.42 USD')
  })

  it('brings the money back with a look; another account’s rules never answer for it (D-1144); fails closed while read', () => {
    for (const [, of] of PLACES) expect(moneyIn(of(looked)).length).toBeGreaterThan(0)
    for (const markup of hiddenBy) {
      for (const [, of] of PLACES) expect(moneyIn(of(markup))).toEqual([])
    }
  })

  it('fails closed outside a page that says whose money it is — a MoneyR alone is «••••»', () => {
    const alone = text(renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(MoneyR, { figure: pair(942, 200, 1), currency: 'USD' }))))
    expect(alone).toBe(`${VEIL}·+2.00R`)
  })
})

/**
 * **«آمار» hidden by its own eye** (STATS-EYE-1, D-1156): under the page's own hide every block follows it, though the
 * rule shows the balance or a look lifted it — the trade table EVERY row, a past day's too; the answer the pointer's box and
 * its aria-live line read is the scope's (`charts/pointer.ts` draws no money while it is veiled). The exports are not the
 * page. Red-proofs: the page's hide ignored by the veil (every place); the trade table's rows read without it.
 */
const pageHidden = (rules: DayRulesState): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayRulesContext, { value: rules },
    createElement(PageMoneyContext, { value: 'hidden' }, createElement(StatsBody, { report: FULL })))))
const hiddenByPage = [pageHidden(rulesOf('shown')), pageHidden(rulesOf('hidden', FULL.account_id, { revealed: new Set([`${FULL.account_id}:${TODAY}`]) }))]

describe('«آمار» hidden by its own eye (STATS-EYE-1, D-1156)', () => {
  it.each(PLACES)('%s: none, though the rule shows it or a look lifted it', (_place, of) => {
    for (const markup of hiddenByPage) expect(moneyIn(of(markup))).toEqual([])
  })

  it('the trade table too, EVERY row — a past day’s money as well (D-1018 hides today’s alone; the page’s eye all)', () => {
    expect(moneyIn(block('trades', shown)).length).toBeGreaterThan(0) // the same rows, shown
    for (const markup of hiddenByPage) expect(moneyIn(block('trades', markup))).toEqual([])
  })

  it('the answer the pointer’s box and its aria-live line read: veiled under the page’s hide, whatever the rule', () => {
    const answer = (money: 'by-rule' | 'hidden'): string => {
      const Probe = () => createElement('i', null, useStatsMoney())
      return text(renderToStaticMarkup(createElement(DayRulesContext, { value: rulesOf('shown') },
        createElement(PageMoneyContext, { value: money }, createElement(StatsMoneyScope, { accountId: FULL.account_id, children: createElement(Probe) })))))
    }
    expect([answer('by-rule'), answer('hidden')]).toEqual(['shown', 'veiled'])
  })

  it('the exports are not the page: «ذخیرهٔ CSV» and «خروجی برای AI» read no veil and no eye', () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, 'StatsExports.tsx'), 'utf8')
    expect(source).not.toMatch(/day-rules|useBalanceVeil|useStatsMoney|PageMoney|statsChoice/)
  })
})

describe('a money draw on «آمار» is a named one', () => {
  // Every file of the page that draws money itself (`Money`, `formatMinor`) — each behind the page's veil or a row's (D-1018).
  // A new block that draws money must say how it is hidden, and be named here: the list is the place that holds it. Its
  // helpers (`.ts`) are read too — a money string built outside a component is still drawn (the review's M1).
  const NAMED = ['KpiRow.tsx', 'MoneyR.tsx', 'TradeTable.tsx', 'charts/DailyChart.tsx', 'charts/EquityChart.tsx', 'charts/RollingChart.tsx', 'charts/pointer.ts']
  const root = path.resolve(import.meta.dirname)
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(path.join(dir, entry.name))
      : /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts') && entry.name !== 'stats-fixture.ts' ? [path.join(dir, entry.name)] : [])

  it('only the named files draw money', () => {
    const drawing = files(root).filter((file) => /<Money\b|formatMinor\(/.test(fs.readFileSync(file, 'utf8')))
    expect(drawing.map((file) => path.relative(root, file).replaceAll('\\', '/')).sort()).toEqual(NAMED)
  })
})
