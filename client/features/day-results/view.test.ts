import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayResults } from '../../../shared/schemas/day-results.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { ResultLines } from './ResultLines.tsx'
import { RailFigure, railLabelOf } from './ResultsRail.tsx'
import { dayResultsView, railText, type Line } from './view.ts'

/**
 * **«کارنامهٔ روز», drawn from C1's answer** (DAY-STATS-1 §2.2, §4.1; D-1158) — static markup (D-034). His own 2026-11-24 and
 * 2026-11-25 (the plan's §1.2, recounted to the cent by the real code) as fixtures: every line's words exact, each figure its
 * own left-to-right isolate in its ink; the hidden balance with no money anywhere; a partial R never passed off as the day's.
 */
const amount = (n: number, net: number, r: number | null, rN: number) => ({
  n, sum: { net_minor: net, r_hundredths: r === null ? null : r * n, r_n: rN }, per_trade: n === 0 ? null : { net_minor: Math.trunc(net / n), r_hundredths: r, r_n: rN },
})
const BEST_24 = { card_id: 'T-3QGYV', occurred_at: '2026-11-24T18:10:12+03:30', figure: { net_minor: 5_200, r_hundredths: 111, r_n: 1 }, direction: 'SHORT', symbol: 'XAUUSD' } as const
const NOV_24: DayResults = {
  day: '2026-11-24', currency: 'USD',
  trades: { n: 11, open_n: 0, ideas_n: 9 },
  closed: { n: 11, wins: amount(5, 30_000, 102, 5), losses: amount(6, -22_315, -109, 6), flat_n: 0, net: { net_minor: 7_685, r_hundredths: -142, r_n: 11 } },
  adherence: { yes: 5, partly: 3, no: 1, unanswered: 2 },
  best: BEST_24,
  balance: { start_minor: 992_273, end_minor: 999_958, pnl_minor: 7_685, pnl_bp: 77, moved_otherwise: false },
}
const NOV_25: DayResults = {
  day: '2026-11-25', currency: 'USD',
  trades: { n: 2, open_n: 0, ideas_n: 1 },
  closed: { n: 2, wins: amount(2, 15_854, 154, 2), losses: amount(0, 0, null, 0), flat_n: 0, net: { net_minor: 15_854, r_hundredths: 308, r_n: 2 } },
  adherence: { yes: 2, partly: 0, no: 0, unanswered: 0 },
  best: { card_id: 'T-NMR27', occurred_at: '2026-11-25T13:37:40+03:30', figure: { net_minor: 10_400, r_hundredths: 202, r_n: 1 }, direction: 'SHORT', symbol: 'XAUUSD' },
  balance: { start_minor: 999_958, end_minor: 1_015_812, pnl_minor: 15_854, pnl_bp: 159, moved_otherwise: false },
}
const with_ = (base: DayResults, over: Partial<DayResults>): DayResults => ({ ...base, ...over })

const markupOf = (lines: readonly Line[], words: typeof en = en): string =>
  renderToStaticMarkup(createElement(ResultLines, { lines, currency: 'USD', words, onGo: () => undefined }))
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')
/** Each line's text, by its key. */
const linesOf = (results: DayResults, veiled: boolean, words: typeof en = en): Record<string, string> => {
  const markup = markupOf(dayResultsView(results, { veiled }).lines, words)
  const out: Record<string, string> = {}
  for (const [, key, inner] of markup.matchAll(/<p[^>]*data-day-results-line="([^"]+)"[^>]*>(.*?)<\/p>/g)) out[key ?? ''] = text(inner ?? '')
  return out
}
/** Money in a line: a currency, or a figure of two decimals that is neither an R nor a percent. */
const MONEY = /USD|\d{1,3},\d{3}\.\d{2}|\d+\.\d{2}(?!R|%)/
/** Every money figure of his 2026-11-24 — the rail's R («−1.42», its unit on a line of its own) is none of them. */
const MONEY_24 = /USD|76\.85|9,922\.73|9,999\.58|52\.00|300\.00|223\.15|60\.00|37\.19/

describe('a past day, his 2026-11-24', () => {
  it('says each line exactly, in English and in Farsi', () => {
    expect(linesOf(NOV_24, false)).toEqual({
      trades: 'Trades 11 Ideas 9',
      outcomes: 'Won 5 Lost 6',
      net: 'Net +76.85 USD −1.42R',
      averages: 'Average win +1.02R Average loss −1.09R',
      balance: 'Balance 9,922.73 → 9,999.58 USD +0.77%',
      adherence: 'Per plan 5 of 11 Partly 3 Unanswered 2',
      best: 'Best trade +1.11R Sell 18:10',
    })
    expect(linesOf(NOV_24, false, fa)).toEqual({
      trades: '11 معامله 9 ایده',
      outcomes: '5 برد 6 باخت',
      net: 'خالص +76.85 USD −1.42R',
      averages: 'میانگین برد +1.02R میانگین باخت −1.09R',
      balance: 'بالانس 9,922.73 → 9,999.58 USD +0.77%',
      adherence: 'طبق پلن 5 از 11 3 تا حدی 2 بی‌پاسخ',
      best: 'بهترین معامله +1.11R فروش 18:10',
    })
  })

  it('isolates every figure left to right with its sign and unit, money and R each in its own sign\'s ink', () => {
    const markup = markupOf(dayResultsView(NOV_24, { veiled: false }).lines)
    for (const figure of ['11', '9', '5', '6', '1.02R', '1.09R', '+1.11R', '+0.77%']) expect(markup).toMatch(new RegExp(`<bdi dir="ltr"[^>]*>[+−]?${figure.replace(/[+.]/g, '\\$&')}</bdi>`))
    expect(markup).toMatch(/<bdi dir="ltr"[^>]*data-tone="loss"[^>]*>−1\.42R<\/bdi>/)
    expect(markup).toMatch(/data-tone="profit"[^>]*>\+1\.02R</)
    expect(markup).toMatch(/data-tone="loss"[^>]*>−1\.09R</)
    expect(markup).toMatch(/data-tone="profit"[^>]*>\+0\.77%</)
    // The money and the R disagree in sign on this day: each wears its own.
    expect(markup).toMatch(/class="[^"]*profit[^"]*"[^>]*dir="ltr">\+76\.85/)
    // The two balances in ONE left-to-right run, the currency once at its end.
    expect(markup).toMatch(/<bdi dir="ltr"[^>]*data-balance-pair[^>]*>.*9,922\.73.*→.*9,999\.58.*USD.*<\/bdi>/)
    // The change and the ideas say what they mean in words, on hover.
    expect(markup).toContain(`title="${en.changeHint}"`)
    expect(markup).toContain(`title="${en.ideasHint}"`)
  })

  it('names the best trade\'s press by its side and time — a button to its card', () => {
    const markup = markupOf(dayResultsView(NOV_24, { veiled: false }).lines)
    expect(markup).toMatch(/<button type="button"[^>]*aria-label="Go to the Sell trade of 18:10"[^>]*data-day-results-best="T-3QGYV"/)
  })
})

describe('his 2026-11-25', () => {
  it('says two trades in one idea, both won, no loser\'s average, every trade by plan', () => {
    expect(linesOf(NOV_25, false)).toEqual({
      trades: 'Trades 2 Ideas 1',
      outcomes: 'Won 2 Lost 0',
      net: 'Net +158.54 USD +3.08R',
      averages: 'Average win +1.54R',
      balance: 'Balance 9,999.58 → 10,158.12 USD +1.59%',
      adherence: 'Per plan 2 of 2',
      best: 'Best trade +2.02R Sell 13:37',
    })
  })
})

describe('the balance hidden', () => {
  it('draws no money anywhere: the net\'s R alone, the change against the day\'s start, no balance line', () => {
    const lines = linesOf(NOV_24, true)
    expect(lines).toEqual({
      trades: 'Trades 11 Ideas 9',
      outcomes: 'Won 5 Lost 6',
      net: 'Net −1.42R',
      averages: 'Average win +1.02R Average loss −1.09R',
      againstStart: 'Against the day’s start +0.77%',
      adherence: 'Per plan 5 of 11 Partly 3 Unanswered 2',
      best: 'Best trade +1.11R Sell 18:10',
    })
    const markup = markupOf(dayResultsView(NOV_24, { veiled: true }).lines)
    expect(text(markup)).not.toMatch(MONEY)
    expect(markup).not.toMatch(MONEY_24)
    expect(linesOf(NOV_24, true, fa)['againstStart']).toBe('نسبت به شروع روز +0.77%')
  })

  it('says nothing of the balance moving otherwise, and no line at all for a start that gives no percent', () => {
    const moved = with_(NOV_24, { balance: { start_minor: 992_273, end_minor: 1_002_273, pnl_minor: 10_000, pnl_bp: 101, moved_otherwise: true } })
    expect(Object.keys(linesOf(moved, true))).not.toContain('moved')
    expect(markupOf(dayResultsView(moved, { veiled: true }).lines)).not.toMatch(MONEY)
    const noStart = with_(NOV_24, { balance: { start_minor: 0, end_minor: 7_685, pnl_minor: 7_685, pnl_bp: null, moved_otherwise: false } })
    expect(Object.keys(linesOf(noStart, true))).not.toContain('againstStart')
  })

  it('keeps the rail\'s name and figure free of money — they are R already', () => {
    const { rail } = dayResultsView(NOV_24, { veiled: true })
    expect(railLabelOf(rail, en)).not.toMatch(MONEY_24)
    expect(renderToStaticMarkup(createElement(RailFigure, { rail }))).not.toMatch(MONEY_24)
  })
})

describe('a partial R is never passed off as the day\'s', () => {
  const partly = with_(NOV_24, {
    trades: { n: 9, open_n: 0, ideas_n: 9 },
    closed: { n: 9, wins: amount(5, 30_000, 120, 3), losses: amount(4, -18_000, -100, 1), flat_n: 0, net: { net_minor: 12_000, r_hundredths: 150, r_n: 4 } },
    adherence: { yes: 9, partly: 0, no: 0, unanswered: 0 },
  })

  it('says how many closed trades have an R after the net\'s, and after each side\'s mean', () => {
    const lines = linesOf(partly, false)
    expect(lines['net']).toBe('Net +120.00 USD +1.50R R for 4 of 9')
    expect(lines['averages']).toBe('Average win +1.20R 3 of 5 Average loss −1.00R 1 of 4')
    expect(linesOf(partly, false, fa)['net']).toBe('خالص +120.00 USD +1.50R R برای 4 از 9')
  })

  it('draws no figure on the rail — its name says how many have an R', () => {
    const { rail } = dayResultsView(partly, { veiled: false })
    expect(rail).toEqual({ shows: 'partial', partial: { n: 4, of: 9 } })
    expect(renderToStaticMarkup(createElement(RailFigure, { rail }))).toBe('')
    expect(railLabelOf(rail, fa)).toBe('کارنامهٔ روز — R برای 4 از 9. برای باز کردن بزنید.')
  })

  it('says «No R» when no closed trade has one, and the narrow line carries no R', () => {
    const none = with_(partly, { closed: { ...partly.closed, wins: amount(5, 30_000, null, 0), losses: amount(4, -18_000, null, 0), net: { net_minor: 12_000, r_hundredths: null, r_n: 0 } } })
    const lines = linesOf(none, false)
    expect(lines['net']).toBe('Net +120.00 USD No R')
    expect(lines).not.toHaveProperty('averages')
    expect(dayResultsView(none, { veiled: false }).narrow).toEqual({ trades: 9, wins: 5, losses: 4, r: null })
    expect(dayResultsView(partly, { veiled: false }).narrow?.r).toBeNull()
  })
})

describe('what each line says only when it applies', () => {
  it('names a breakeven only when there is one — a net of exactly 0 — and an open trade only when one is', () => {
    const flat = with_(NOV_24, { trades: { n: 11, open_n: 1, ideas_n: 11 }, closed: { ...NOV_24.closed, n: 10, losses: amount(4, -22_315, -109, 4), flat_n: 1 } })
    const lines = linesOf(flat, false)
    expect(lines['trades']).toBe('Trades 11 Open 1')
    expect(lines['outcomes']).toBe('Won 5 Lost 4 Breakeven 1')
    expect(markupOf(dayResultsView(flat, { veiled: false }).lines)).toContain(`title="${en.flatHint}"`)
    expect(linesOf(flat, false, fa)['outcomes']).toBe('5 برد 4 باخت 1 سربه‌سر')
  })

  it('never says an unanswered «per plan» is «no»: it counts it apart', () => {
    expect(linesOf(with_(NOV_24, { adherence: { yes: 5, partly: 0, no: 4, unanswered: 2 } }), false)['adherence']).toBe('Per plan 5 of 11 Unanswered 2')
  })

  it('names the best trade only with two or more closed — and on a day of losers, the least loss', () => {
    const one = with_(NOV_25, { trades: { n: 1, open_n: 0, ideas_n: 1 }, closed: { ...NOV_25.closed, n: 1, wins: amount(1, 10_400, 202, 1) } })
    expect(linesOf(one, false)).not.toHaveProperty('best')
    const losers = with_(NOV_24, { best: { ...BEST_24, figure: { net_minor: -2_000, r_hundredths: -40, r_n: 1 }, direction: 'LONG', occurred_at: '2026-11-24T09:05:00+03:30' } })
    expect(linesOf(losers, false)['best']).toBe('Best trade −0.40R Buy 09:05')
    expect(linesOf(with_(NOV_24, { best: null }), false)).not.toHaveProperty('best')
  })

  it('tones a losing net\'s money and the change each by its own sign — a loss under 0.005 % reads 0.00% in the loss ink', () => {
    const tiny = with_(NOV_24, { closed: { ...NOV_24.closed, net: { net_minor: -7_685, r_hundredths: 142, r_n: 11 } }, balance: { start_minor: 1_000_000, end_minor: 999_996, pnl_minor: -4, pnl_bp: 0, moved_otherwise: false } })
    const markup = markupOf(dayResultsView(tiny, { veiled: false }).lines)
    expect(linesOf(tiny, false)['net']).toBe('Net −76.85 USD +1.42R')
    expect(markup).toMatch(/class="[^"]*loss[^"]*"[^>]*dir="ltr">−76\.85/)
    expect(markup).toMatch(/data-tone="loss"[^>]*>0\.00%</)
  })

  it('leaves out the percent of a start that gives none, and says when the balance moved otherwise', () => {
    expect(linesOf(with_(NOV_24, { balance: { start_minor: 0, end_minor: 7_685, pnl_minor: 7_685, pnl_bp: null, moved_otherwise: false } }), false)['balance']).toBe('Balance 0.00 → 76.85 USD')
    const moved = linesOf(with_(NOV_24, { balance: { start_minor: 992_273, end_minor: 999_958, pnl_minor: 7_685, pnl_bp: 77, moved_otherwise: true } }), false)
    expect(moved['moved']).toBe(en.movedOtherwise)
  })

  it('on a day with no trade says so — and its balance when there is one', () => {
    const empty: DayResults = {
      day: '2026-11-22', currency: 'USD', trades: { n: 0, open_n: 0, ideas_n: 0 },
      closed: { n: 0, wins: amount(0, 0, null, 0), losses: amount(0, 0, null, 0), flat_n: 0, net: null },
      adherence: { yes: 0, partly: 0, no: 0, unanswered: 0 }, best: null, balance: null,
    }
    expect(linesOf(empty, false)).toEqual({ none: 'No trade was recorded on this day.' })
    expect(linesOf(with_(empty, { balance: { start_minor: 1_000_000, end_minor: 1_050_000, pnl_minor: 0, pnl_bp: 0, moved_otherwise: true } }), false)).toEqual({
      none: 'No trade was recorded on this day.', balance: 'Balance 10,000.00 → 10,500.00 USD 0.00%', moved: en.movedOtherwise,
    })
    expect(dayResultsView(empty, { veiled: false })).toMatchObject({ rail: { shows: 'none' }, narrow: null })
  })
})

describe('the folded rail', () => {
  it('shows the day\'s net R in its ink, «R» under it, the exact figure in its name', () => {
    const { rail } = dayResultsView(NOV_24, { veiled: false })
    expect(rail).toEqual({ shows: 'r', figure: { text: '−1.42', tone: 'loss' }, label: '−1.42R' })
    const markup = renderToStaticMarkup(createElement(RailFigure, { rail }))
    expect(markup).toContain('data-day-results-rail="loss"')
    expect(text(markup)).toBe('−1.42R')
    expect(railLabelOf(rail, fa)).toBe('کارنامهٔ روز — خالص \u2066−1.42R\u2069. برای باز کردن بزنید.')
  })

  it('from ±10 R writes one decimal, rounded against him — a gain down, a loss away from zero', () => {
    expect([railText(1_245), railText(-1_245), railText(1_000), railText(-1_000), railText(-1_241), railText(999), railText(-999), railText(0)])
      .toEqual(['+12.4', '−12.5', '+10.0', '−10.0', '−12.5', '+9.99', '−9.99', '0.00'])
  })

  it('draws the drawing alone with no closed trade', () => {
    const open = with_(NOV_24, { closed: { n: 0, wins: amount(0, 0, null, 0), losses: amount(0, 0, null, 0), flat_n: 0, net: null }, trades: { n: 1, open_n: 1, ideas_n: 1 } })
    expect(dayResultsView(open, { veiled: false }).rail).toEqual({ shows: 'none' })
    expect(railLabelOf({ shows: 'none' }, en)).toBe('The day’s results. Press to open.')
  })
})

describe('the narrow line\'s figures', () => {
  it('are the trades, W · L and the net R — never money', () => {
    expect(dayResultsView(NOV_24, { veiled: false }).narrow).toEqual({ trades: 11, wins: 5, losses: 6, r: '−1.42R' })
  })
})
