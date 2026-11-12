import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { MISTAKE_IDS } from '../../../shared/mistakes/index.ts'
import { StatsReportSchema, type Amount, type StatsReport } from '../../../shared/schemas/stats.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { STATS_WORDS } from './locale/index.ts'
import { STATS_SECTIONS } from './sections.ts'
import { loadErrorText, StatsBody } from './StatsPage.tsx'

/**
 * **The page as it is drawn** (STATS-1A, STATS-1B; UI_DESIGN_SYSTEM §9 P6) — the report's every block in the page's one
 * order, no R on the page without its money beside it (R5), a cell under five trades drawn with its n and no figure (R2).
 * Red-proofs, each against this file alone: an R drawn without its money (STATS-1A's, and STATS-1B's in the 2×2's trade
 * list); a small cell drawn with its figures; a block out of its place.
 */
const pair = (net: number, r: number | null, n: number) => ({ net_minor: net, r_hundredths: r, r_n: r === null ? 0 : n })
const amount = (n: number, net: number, r: number | null): Amount => ({ n, sum: pair(net, r, n), per_trade: n === 0 ? null : pair(Math.round(net / n), r === null ? null : Math.round(r / n), n) })
const listed = (hhmm: string, net: number, r: number) => ({ card_id: `t${hhmm}`, journal_day: '2026-10-20', occurred_at: `2026-10-20T${hhmm}:00+03:30`, figure: pair(net, r, 1) })
const tile = (skill: string, n: number, score: number | null, lowest: boolean) => ({ skill, n, score, lowest, components: [] })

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
})

const html = (report: StatsReport = REPORT, language: Language = 'en'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(StatsBody, { report })))
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&')

/**
 * Every marked cell whose text holds an R figure but no money figure — what R5 forbids. Cells and list items are read
 * apart, so a list item inside a marked cell (the 2×2's trades) is held on its own, not by its cell's other money.
 */
function rWithoutMoney(markup: string): string[] {
  return ['td', 'li'].flatMap((tag) => [...markup.matchAll(new RegExp(`<${tag}\\b[^>]*data-cell="[^"]+"[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))])
    .map((match) => text(match[1] ?? ''))
    .filter((cell) => /\d\.\d{2}R/.test(cell) && !/\d\.\d{2}\s*USD/.test(cell))
}

/** One block's markup: from its section's opening tag to the next section. */
function block(id: string, markup = html()): string {
  const after = markup.split(`data-stats-section="${id}"`)[1] ?? ''
  return (after.slice(after.indexOf('>') + 1).split('<section')[0]) ?? ''
}

describe('the statistics page as drawn', () => {
  it('draws every block in the page’s one order — STATS-1B’s six where part 1 held their places', () => {
    const order = [...html().matchAll(/data-stats-section="([^"]+)"/g)].map((match) => match[1])
    expect(order).toEqual([
      'execution', 'jeff-2x2', 'skill-scores', 'equity', 'works', 'breakout-anticipation', 'move-capture', 'costs', 'mistakes', 'small', 'missed', 'mechanical-vs-me', 'speed',
    ])
    expect(order.filter((id) => id !== 'mistakes')).toEqual([...STATS_SECTIONS])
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

describe('STATS-1B’s blocks as drawn', () => {
  it('draws the 2×2 with n in every cell and his two captions — no other prose', () => {
    const fa = text(block('jeff-2x2', html(REPORT, 'fa')))
    expect(fa).toContain('زیان با فرایند درست = داده')
    expect(fa).toContain('سود با فرایند شکسته = خطر')
    const en = text(block('jeff-2x2'))
    for (const n of ['n 5', 'n 1', 'n 0', 'n 6']) expect(en).toContain(n)
    expect(en.replace(/Trades \(\d+\)|\d{4}-\d{2}-\d{2} \d{2}:\d{2}|[+−-]?[\d,]+\.\d{2} USD|[+−-]?\d+\.\d{2}R|no R|n \d+|small sample|Total|Per trade|·|:|\s/g, ''))
      .toBe('Process×outcomeWonLostProcessrightLosswiththerightprocess=dataProcessbrokenProfitwithabrokenprocess=danger')
  })

  it('draws a 2×2 cell under five with its n and «نمونه کم», its trades by day and time — no figure (R2)', () => {
    const cell = text(html().match(/<td[^>]*data-cell="process-RIGHT_LOST"[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? '')
    expect(cell).toBe('n 1 small sampleLoss with the right process = dataTrades (1)2026-10-20 10:00')
  })

  it('draws the month’s three tiles — score and n, or n and «نمونه کم» — and «کمترین» on the lowest', () => {
    const tiles = [...html(REPORT, 'fa').matchAll(/<li[^>]*data-skill="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)].map((match) => [match[1], text(match[2] ?? '')])
    expect(tiles).toEqual([['IDEA', 'ایده62n 12کمترین'], ['EXECUTION', 'اجرا65n 8'], ['PERFORMANCE', 'عملکردنمونه کمn 3']])
  })

  it('names each breakout bucket by the shared edges, and the rate under five triggered as «نمونه کم»', () => {
    const rows = [...html().matchAll(/<tr[^>]*data-breakout[^>]*>([\s\S]*?)<\/tr>/g)].map((match) => text(match[1] ?? ''))
    expect(rows).toEqual(['Compression: under 0.6063 · 50.00%5+4.71 USD·+1.00R+0.94 USD·+0.20R', 'News: not known2small sample0small sample'])
    expect(text(block('breakout-anticipation'))).toContain('Plans stamped: 8 · not triggered: 1')
  })

  it('draws the capture money first, and «مکانیکی در برابر من» side by side — or what it compares, when there is nothing', () => {
    expect(text(block('move-capture'))).toContain('Median capture: 40.00% (n 5)Best moves: +24.00 USD·+2.20RRealised: +6.00 USD·+0.50RGiven back: +18.00 USD·+1.70R')
    expect(text(block('mechanical-vs-me'))).toContain('Me6+6.00 USD·+0.60R+1.00 USD·+0.10RMechanical player2small sample')
    expect(text(block('mechanical-vs-me', html({ ...REPORT, versus: null }, 'fa'))))
      .toContain('فقط روزهایی از شبیه‌ساز را مقایسه می‌کند که بازیکن مکانیکی در آن‌ها پلن گذاشت — در این بازه روزی نیست.')
  })

  it('says the speed medians, a median of fewer than five as n and «نمونه کم»', () => {
    expect(text(block('speed'))).toBe('SpeedAnalysis → plan: median 3 min 30 s (n 6)Plan → send: n 3 small sample')
  })
})

/** **A failed read in his language** (UX-8 B3, D-981): the server's name becomes its sentence, never «internal error». */
describe('a failed read on the page', () => {
  it('says the name the server gave in Farsi, the app’s bare «internal error» as the server-error sentence, and a refusal as it came', () => {
    expect(loadErrorText(STATS_WORDS.fa, 'JOURNAL_BUSY')).toBe('آمار خوانده نشد: ژورنال همان لحظه مشغول بود — چند لحظه بعد صفحه را دوباره باز کنید')
    expect(loadErrorText(STATS_WORDS.fa, 'internal error')).toBe('آمار خوانده نشد: خطای سرور — جزئیاتش در لاگ سرور ثبت شد')
    expect(loadErrorText(STATS_WORDS.fa, 'DATA_INCOHERENT')).toBe('آمار خوانده نشد: داده‌های آمار با هم نمی‌خوانند — جایش در لاگ سرور ثبت شد')
    expect(loadErrorText(STATS_WORDS.en, 'JOURNAL_UNREADABLE')).toBe('The statistics could not be read: the journal file could not be opened — the server log says why')
    expect(loadErrorText(STATS_WORDS.en, 'no trades dataset')).toBe('The statistics could not be read: no trades dataset')
  })
})
