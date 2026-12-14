import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { MISTAKE_IDS } from '../../../shared/mistakes/index.ts'
import { StatsReportSchema, type Amount, type StatsReport } from '../../../shared/schemas/stats.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { StatsSections } from './StatsPage.tsx'
import { StatsMoneyContext, type StatsMoney } from './statsMoney.tsx'

/**
 * **One report with every block, and the reads its render tests make** (STATS-1A … STATS-1C) — shared by
 * `stats-render.test.ts` and `stats-render-1c.test.ts`, so the page is held as one page. Test support only: nothing in
 * the app imports it. The report goes through `StatsReportSchema`, so it is a report the server could send.
 */
export const pair = (net: number, r: number | null, n: number) => ({ net_minor: net, r_hundredths: r, r_n: r === null ? 0 : n })
export const amount = (n: number, net: number, r: number | null): Amount => ({ n, sum: pair(net, r, n), per_trade: n === 0 ? null : pair(Math.round(net / n), r === null ? null : Math.round(r / n), n) })
const listed = (hhmm: string, net: number, r: number) => ({ card_id: `t${hhmm}`, journal_day: '2026-10-20', occurred_at: `2026-10-20T${hhmm}:00+03:30`, figure: pair(net, r, 1) })
const tile = (skill: string, n: number, score: number | null, lowest: boolean) => ({ skill, n, score, lowest, components: [] })
/** An expectancy: its mean in money and R, n and the n with an R, and the R interval. */
export const expectancy = (n: number, net: number, rN: number, r: number | null, low: number | null, high: number | null) =>
  ({ net_minor: net, r_hundredths: r, r_n: rN, n, r_unknown_n: n - rN, r_low_hundredths: low, r_high_hundredths: high })

export const REPORT: StatsReport = StatsReportSchema.parse({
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
  process: {
    RIGHT_WON: { amount: amount(5, 2_355, 500), trades: ['09:00', '09:10', '09:20', '09:30', '09:40'].map((hhmm) => listed(hhmm, 471, 100)) },
    RIGHT_LOST: { amount: amount(1, -471, -100), trades: [listed('10:00', -471, -100)] },
    BROKEN_WON: { amount: amount(0, 0, null), trades: [] },
    BROKEN_LOST: { amount: amount(6, -1_413, -300), trades: ['11:00', '11:10', '11:20', '11:30', '11:40', '11:50'].map((hhmm) => listed(hhmm, -235, -50)) },
  },
  skills: [{ month: '2026-10', tiles: [tile('IDEA', 12, 62, true), tile('EXECUTION', 8, 65, false), tile('PERFORMANCE', 3, null, false)], entry_distance: { median_atr_hundredths: 43, n: 6 } }],
  breakouts: {
    stamped_n: 8, no_trigger_n: 1,
    cells: [
      { dimension: 'compression', key: 'TIGHT', triggered_n: 6, followed_n: 3, follow_bp: 5000, taken: amount(5, 471, 100) },
      { dimension: 'news', key: null, triggered_n: 2, followed_n: 1, follow_bp: 5000, taken: amount(0, 0, null) },
    ],
  },
  capture: { n: 6, median_capture_hundredths: 4000, capture_n: 5, available: pair(2_400, 220, 4), realised: pair(600, 50, 4), given_back: pair(1_800, 170, 4) },
  versus: { days_n: 2, mine: amount(6, 600, 60), player: amount(2, 0, 0) },
  speed: { analysis_to_plan: { median_s: 210, n: 6 }, plan_to_send: { median_s: 45, n: 3 } },
  // STATS-1C group A (D-986)
  expectancy: expectancy(12, 98, 11, 23, -18, 64),
  typed_later: null, // PLAYS-1C: none typed here — `stats-render-plays1c.test.ts` draws one
  win_loss: { wins: amount(6, 2_355, 500), losses: amount(5, -1_177, -300), flat_n: 1, payoff: { net_hundredths: 167, r_hundredths: 139 } },
  rolling: { w20: [], w50: [] },
  plays_after_close: [],
  plays: [
    // PLAY-1A (D-991): by name, the versions under it — SP2L's two add up to it.
    {
      play: 'SP2L', n: 7, wins_n: 4, win_bp: 5714, expectancy: expectancy(7, 214, 7, 43, -10, 96), total: pair(1_500, 300, 7), versions: [
        { version: '1.0', n: 5, wins_n: 3, win_bp: 6000, expectancy: expectancy(5, 260, 5, 50, -10, 110), total: pair(1_300, 250, 5) },
        { version: '1.1', n: 2, wins_n: 1, win_bp: 5000, expectancy: expectancy(2, 100, 2, 25, -50, 100), total: pair(200, 50, 2) },
      ],
    },
    { play: 'Main', n: 1, wins_n: 0, win_bp: 0, expectancy: expectancy(1, -147, 1, -50, null, null), total: pair(-147, -50, 1), versions: [] },
    { play: null, n: 4, wins_n: 2, win_bp: 5000, expectancy: expectancy(4, -46, 3, -7, -40, 30), total: pair(-185, -20, 3), versions: [] },
  ],
  // HOUG-1 (D-1027): «Main» by his own tags — on the wire, drawn once item 3's block is built (queued).
  main_tags: [{ tag: 'خارج از سیگنال', n: 1, wins_n: 0, win_bp: 0, expectancy: expectancy(1, -147, 1, -50, null, null), total: pair(-147, -50, 1) }],
  // STATS-1C group B (D-987)
  win_rate: { n: 12, wins_n: 6, bp: 5000 },
  caps: {
    daily: { state: 'measured', limit_bp: 500, day: '2026-10-21', used_minor: 8000, cap_minor: 50_000, used_bp: 1600, bound: true, measured_n: 1, unmeasured_n: 1 },
    total: { state: 'off' },
  },
  daily: [
    { day: '2026-10-20', total: pair(236, 50, 5), cumulative: pair(236, 50, 5) },
    { day: '2026-10-21', total: null, cumulative: pair(236, 50, 5) },
    { day: '2026-10-22', total: pair(942, 200, 1), cumulative: pair(1_178, 250, 6) },
  ],
  outcomes: {
    n: 12,
    parts: [
      { part: 'win', n: 5, share_bp: 4167 }, { part: 'loss', n: 4, share_bp: 3333 }, { part: 'breakeven', n: 1, share_bp: 833 },
      { part: 'early_exit', n: 1, share_bp: 833 }, { part: 'outside_plan', n: 1, share_bp: 833 },
    ],
  },
  // PLAY-1A (D-994): the missed plans per play — hypothetical; Σ n = missed.n (2).
  missed_plays: [
    {
      play: 'T-3ID', n: 2, target_n: 1, stop_n: 0, neither_n: 0, ambiguous_n: 0, unread_n: 1, win_bp: 10_000, r_n: 1, r_mean_hundredths: 200, r_low_hundredths: null, r_high_hundredths: null,
      versions: [{ version: '0.1', n: 2, target_n: 1, stop_n: 0, neither_n: 0, ambiguous_n: 0, unread_n: 1, win_bp: 10_000, r_n: 1, r_mean_hundredths: 200, r_low_hundredths: null, r_high_hundredths: null }],
    },
  ],
  trades: [
    { card_id: 't0001', journal_day: '2026-10-22', occurred_at: '2026-10-22T10:42:00+03:30', setup: 'SP2L v1.0', figure: pair(942, 200, 1), plan_adherence: 'YES', rr_hundredths: 200, symbol: 'XAUUSD', direction: 'LONG', entry: '4024.58', stop: '4020.00', target: '4033.74', swap_minor: -12, commission_minor: -70, closed_day: '2026-10-22', setup_named_after_close: false },
    { card_id: 't0002', journal_day: '2026-10-20', occurred_at: '2026-10-20T09:00:00+03:30', setup: null, figure: pair(-471, null, 0), plan_adherence: null, rr_hundredths: null, symbol: null, direction: null, entry: null, stop: null, target: null, swap_minor: null, commission_minor: null, closed_day: '2026-10-20', setup_named_after_close: false },
  ],
})

/**
 * The report's sections as the page draws them, their money `shown` unless said (STATS-HIDE-1, D-1150): the page's scope
 * reads the veil of the report's account — what `stats-veil.test.ts` draws through `StatsBody` under the rules it lends.
 */
export const html = (report: StatsReport = REPORT, language: Language = 'en', money: StatsMoney = 'shown'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(StatsMoneyContext, { value: money }, createElement(StatsSections, { report }))))
export const text = (markup: string): string => markup.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&')

/**
 * Every marked cell whose text holds an R figure but no money figure — what R5 forbids. Cells and list items are read
 * apart, so a list item inside a marked cell (the 2×2's trades) is held on its own, not by its cell's other money.
 *
 * **R5's one named exception** (PLAY-1A, D-994; the schema's in `report.test.ts`): the missed plans' table — a
 * hypothetical R, and a missed plan moved no money. It is cut out here, whole and by name, and held by
 * `stats-render-play1a.test.ts` to carry no money at all; every other cell is walked as before.
 */
export const HYPOTHETICAL_TABLE = /<table\b[^>]*data-missed-plays[^>]*>[\s\S]*?<\/table>/g

export function rWithoutMoney(markup: string, hypothetical: 'skip' | 'walk' = 'skip'): string[] {
  const walked = hypothetical === 'skip' ? markup.replace(HYPOTHETICAL_TABLE, '') : markup
  return ['td', 'li'].flatMap((tag) => [...walked.matchAll(new RegExp(`<${tag}\\b[^>]*data-cell="[^"]+"[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))])
    .map((match) => text(match[1] ?? ''))
    .filter((cell) => /\d\.\d{2}R/.test(cell) && !/\d\.\d{2}\s*USD/.test(cell))
}

/** One block's markup: from its section's opening tag to the next section. */
export function block(id: string, markup = html()): string {
  const after = markup.split(`data-stats-section="${id}"`)[1] ?? ''
  return (after.slice(after.indexOf('>') + 1).split('<section')[0]) ?? ''
}
