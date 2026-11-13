import { describe, expect, it } from 'vitest'

import { STATS_WORDS } from './locale/index.ts'
import { STATS_SECTIONS } from './sections.ts'
import { block, html, REPORT, rWithoutMoney, text } from './stats-fixture.ts'
import { loadErrorText } from './StatsPage.tsx'

/**
 * **The page as it is drawn** (STATS-1A, STATS-1B; UI_DESIGN_SYSTEM §9 P6) — the report's every block in the page's one
 * order, no R on the page without its money beside it (R5), a cell under five trades drawn with its n and no figure (R2).
 * Red-proofs, each against this file alone: an R drawn without its money (STATS-1A's, and STATS-1B's in the 2×2's trade
 * list); a small cell drawn with its figures; a block out of its place. The report and the reads are `stats-fixture.ts`'s;
 * STATS-1C's blocks are `stats-render-1c.test.ts`'s.
 */
describe('the statistics page as drawn', () => {
  it('draws every block in the page’s one order — STATS-1B’s six where part 1 held their places', () => {
    const order = [...html().matchAll(/data-stats-section="([^"]+)"/g)].map((match) => match[1])
    expect(order).toEqual([
      'kpi', 'execution', 'outcomes', 'rolling', 'plays', // STATS-1C: the KPI row on top (his B1), then «اجرای پلن»
      'jeff-2x2', 'skill-scores', 'equity', 'daily', 'works', 'breakout-anticipation', 'move-capture', 'costs', 'mistakes', 'small', 'missed',
      'trades', 'mechanical-vs-me', 'speed',
    ])
    expect(order.filter((id) => id !== 'mistakes')).toEqual([...STATS_SECTIONS])
  })

  it('draws «اجرای پلن» — counts with their n, no sentence of judgement (second since STATS-1C’s KPI row)', () => {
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
