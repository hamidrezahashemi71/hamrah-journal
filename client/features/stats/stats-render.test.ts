import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { MISTAKE_IDS } from '../../../shared/mistakes/index.ts'
import { StatsReportSchema, type Amount, type StatsReport } from '../../../shared/schemas/stats.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { STATS_SECTIONS } from './sections.ts'
import { StatsBody } from './StatsPage.tsx'

/**
 * **The page as it is drawn** (STATS-1A; UI_DESIGN_SYSTEM §9 P6) — the report's every block in the page's one order,
 * no R on the page without its money beside it (R5), a cell under five trades drawn with its n and no figure (R2), and
 * nothing at all where part 2 will go. Red-proofs, each against this file alone: an R drawn without its money; a small
 * cell drawn with its figures; a part-2 slot drawing a heading — each turned a case below red.
 */
const pair = (net: number, r: number | null, n: number) => ({ net_minor: net, r_hundredths: r, r_n: r === null ? 0 : n })
const amount = (n: number, net: number, r: number | null): Amount => ({ n, sum: pair(net, r, n), per_trade: n === 0 ? null : pair(Math.round(net / n), r === null ? null : Math.round(r / n), n) })

const REPORT: StatsReport = StatsReportSchema.parse({
  account_id: '7d1b2c3e-0000-4000-8000-000000000001', mode: 'WORK', actor: 'OWNER', currency: 'USD', from: '2026-10-20', to: '2026-10-22',
  closed_n: 12, open_n: 1,
  execution: {
    trades_n: 13, from_plan_n: 4, adherence: { yes: 3, partly: 1, no: 1, unanswered: 8 },
    exits: { closes_n: 12, by_plan_n: 5, other_n: 6, unread_n: 1, by_reason: [{ reason: 'TARGET', n: 5 }, { reason: 'FEAR', n: 6 }] },
    gated_n: 2, gate_rows_n: 3, mistakes_n: 4, mistakes_per_trade_hundredths: 31, setup_outside_n: 1, setup_known_n: 9,
  },
  works: [{ dimension: 'setup', key: 'SP2L@1.0', amount: amount(6, 4_200, 250) }],
  costs: [{ dimension: 'entry_mood', key: 'GREEDY', amount: amount(5, -2_355, -500) }],
  mistakes: MISTAKE_IDS.map((tag) => ({ tag, amount: tag === 'PRE_SPEND' ? amount(4, -900, -200) : amount(0, 0, null) })),
  small: [{ dimension: 'trade_no', key: '3+', amount: amount(4, -1_000, -150) }, { dimension: 'session', key: null, amount: amount(1, 300, null) }],
  equity: {
    points: [
      { day: '2026-10-20', balance_minor: 1_000_236, equity_low_minor: null, bound: false, peak_minor: 1_000_236, r31_floor_minor: 880_000, r30_floor_minor: 950_000 },
      { day: '2026-10-21', balance_minor: 1_051_178, equity_low_minor: 999_824, bound: true, peak_minor: 1_051_178, r31_floor_minor: 880_000, r30_floor_minor: null },
    ],
    profit_factor: { hundredths: 200, n: 12, gross_win_minor: 2_355, gross_loss_minor: 1_177 },
    max_drawdown: { fall: pair(-706, -150, 4), n: 4, bp: 7, from_day: '2026-10-20', to_day: '2026-10-20' },
    losing_streak: { n: 2, total: pair(-706, null, 2) },
    worst_day: { day: '2026-10-20', total: pair(236, 50, 5) },
  },
  missed: { n: 2, target: 1, stop: 0, neither: 0, ambiguous: 0, unread: 1 },
})

const html = (report: StatsReport = REPORT, language: Language = 'en'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(StatsBody, { report })))
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&')

/** Every marked cell whose text holds an R figure but no money figure — what R5 forbids. */
function rWithoutMoney(markup: string): string[] {
  return [...markup.matchAll(/<(td|li)\b[^>]*data-cell="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)]
    .map((match) => text(match[3] ?? ''))
    .filter((cell) => /\d\.\d{2}R/.test(cell) && !/\d\.\d{2}\s*USD/.test(cell))
}

describe('the statistics page as drawn', () => {
  it('draws part 1’s blocks in the page’s one order, and nothing where part 2 goes', () => {
    const order = [...html().matchAll(/data-stats-section="([^"]+)"/g)].map((match) => match[1])
    expect(order).toEqual(['execution', 'equity', 'works', 'costs', 'mistakes', 'small', 'missed'])
    for (const slot of STATS_SECTIONS.filter((section) => section.part === 2)) expect(html()).not.toContain(slot.id)
  })

  it('opens with «اجرای پلن» — counts with their n, no sentence of judgement', () => {
    const block = text(html().split('data-stats-section="equity"')[0] ?? '')
    expect(block).toContain('From a plan: 4 of 13')
    expect(block).toContain('Closes by my rule: 5 of 12 · other 6 · reason not known 1')
    expect(block).toContain('Mistakes per trade: 0.31 (4 tags, n 13)')
  })

  it('says §108 as ruled: «ورود با وجود هشدار پنل», and the hollow point «≤ بدترین حالت» with its hint', () => {
    expect(text(html(REPORT, 'fa'))).toContain('ورود با وجود هشدار پنل: 2 از 13 (3 ردیف)')
    expect(text(html())).toContain('Entered despite a panel warning: 2 of 13 (3 rows)')
    const legend = html(REPORT, 'fa').split('data-equity-chart')[1] ?? ''
    expect(legend).toContain('data-info-hint')
    expect(text(legend)).toContain('≤ بدترین حالت')
    expect(text(legend)).toContain('برآورد از بدترین حرکت معامله‌ها — اکوئیتی واقعی روز از این پایین‌تر نرفته است')
  })

  it('shows no R without its money beside it — and the check itself catches an R alone', () => {
    const markup = html()
    expect([...markup.matchAll(/data-cell=/g)].length).toBeGreaterThan(10)
    expect(rWithoutMoney(markup)).toEqual([])
    expect(rWithoutMoney('<td data-cell="sum"><bdi>+0.50R</bdi></td>')).toEqual(['+0.50R'])
  })

  it('draws a cell under five trades with its n and «نمونه کم», and no figure (R2)', () => {
    const row = html().match(/<tr data-mistake="PRE_SPEND">([\s\S]*?)<\/tr>/)?.[1] ?? ''
    expect(text(row)).toBe('Pre-spent unearned profit4small sample')
    expect(text(html())).toContain('Trade of the day: trade 3 or later n 4 small sample')
    expect(text(html(REPORT, 'fa'))).toContain('نمونه کم')
  })

  it('draws the chart left to right in both languages, and says what to do next when the range holds no trade', () => {
    expect(html(REPORT, 'fa')).toMatch(/<div[^>]*dir="ltr"[^>]*data-chart-ltr/)
    const empty = html({ ...REPORT, execution: { ...REPORT.execution, trades_n: 0 } })
    expect(text(empty)).toBe('No trade in this range — widen the range, or record a #trade first.')
  })
})
