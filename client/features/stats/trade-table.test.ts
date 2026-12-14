import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CardKindId } from '../../../shared/card-kinds/index.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { TradeLine } from '../../../shared/schemas/stats-layout.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayRulesContext, type DayRulesState } from '../day-rules/dayRules.ts'
import { DayTrades } from './DayTrades.tsx'
import { TradeTable } from './TradeTable.tsx'
import { veilDayOf } from './tradeVeil.ts'

/**
 * **The one trade table, as markup** (UX-10B item 7, D-1018; no DOM layer here, D-034): the veil row by row, a figure not
 * recorded said so and never 0, the first column of each page, and the day's fold, which reads nothing until opened.
 */
const TODAY = '2026-11-18'
const ACCOUNT = 'account-1'

const line = (over: Partial<TradeLine>): TradeLine => ({
  card_id: 't1', journal_day: TODAY, occurred_at: `${TODAY}T10:42:00+03:30`, setup: null,
  figure: { net_minor: 94_200, r_hundredths: 200, r_n: 1 }, plan_adherence: null, rr_hundredths: null,
  symbol: 'XAUUSD', direction: 'LONG', entry: '4024.58', stop: '4020.00', target: '4033.74',
  swap_minor: -1_234, commission_minor: -7_000, closed_day: TODAY, setup_named_after_close: false, ...over,
})

const veiledRules = (over: Partial<DayRulesState> = {}): DayRulesState => ({
  accountId: ACCOUNT, status: 'ready', today: { day: TODAY, balance_shown: false } as DayRulesToday,
  unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined, ...over,
})

const inRules = (rules: DayRulesState, element: ReactElement): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DayRulesContext, { value: rules }, element)))

const table = (rows: readonly TradeLine[], rules = veiledRules(), when: 'date-time' | 'time' = 'date-time'): string =>
  inRules(rules, createElement(TradeTable, { rows, currency: 'USD', accountId: ACCOUNT, when }))

const MONEY = ['942.00', '12.34', '70.00']

describe('the balance’s veil, row by row', () => {
  it('a veiled day: net, swap and commission are out of the page, and the R, prices and side stay', () => {
    const html = table([line({})])
    for (const figure of MONEY) expect(html).not.toContain(figure)
    expect(html.match(/data-veiled/g)).toHaveLength(3)
    for (const stays of ['+2.00R', '4024.58', '4020.00', '4033.74', 'XAUUSD', 'Buy']) expect(html).toContain(stays)
  })

  it('a trade opened yesterday and closed today moved today’s balance: veiled', () => {
    const html = table([line({ journal_day: '2026-11-17', closed_day: TODAY })])
    for (const figure of MONEY) expect(html).not.toContain(figure)
    expect(veilDayOf({ journal_day: '2026-11-17', closed_day: TODAY })).toBe(TODAY)
  })

  it('an earlier day is not veiled', () => {
    const html = table([line({ journal_day: '2026-11-17', closed_day: '2026-11-17' })])
    for (const figure of MONEY) expect(html).toContain(figure)
    expect(html).not.toContain('data-veiled')
  })

  it('his look at the balance, and a day whose balance is shown, veil nothing', () => {
    const shown = veiledRules({ today: { day: TODAY, balance_shown: true } as DayRulesToday })
    const looked = veiledRules({ revealed: new Set([`${ACCOUNT}:${TODAY}`]) })
    for (const rules of [shown, looked]) expect(table([line({})], rules)).not.toContain('data-veiled')
  })

  // The owner, 2026-12-04 (D-1142): the switch fails CLOSED — another account's read, even one that says «shown», says
  // nothing of this account. It replaced "another account's rules veil nothing here", which pinned the old fail-open.
  it('another account’s rules say nothing of this one: hidden until its own read says shown', () => {
    const html = table([line({})], veiledRules({ accountId: 'another', today: { day: TODAY, balance_shown: true } as DayRulesToday }))
    for (const figure of MONEY) expect(html).not.toContain(figure)
    expect(html.match(/data-veiled/g)).toHaveLength(3)
  })
})

describe('what a row says', () => {
  it('a cost nobody recorded says so — never 0, and nothing to veil', () => {
    const html = table([line({ swap_minor: null, commission_minor: null })])
    expect(html).toMatch(/data-cell="swap">none</)
    expect(html).toMatch(/data-cell="commission">none</)
    expect(html.match(/data-veiled/g)).toHaveLength(1)
  })

  it('a recorded 0 is a 0', () => {
    const html = table([line({ swap_minor: 0, journal_day: '2026-11-17', closed_day: '2026-11-17' })])
    expect(html).toMatch(/data-cell="swap"><span[^>]*>0\.00/)
  })

  it('a price is shown exactly as the dataset spells it', () => {
    expect(table([line({ entry: '4024.50' })])).toContain('4024.50')
  })

  it('«آمار» names the date and the time; the day’s own page the time alone', () => {
    const dated = table([line({})], veiledRules(), 'date-time')
    expect(dated).toContain(`${TODAY} 10:42`)
    expect(dated).toContain('>Day</th>')
    const timed = table([line({})], veiledRules(), 'time')
    expect(timed).not.toContain(TODAY)
    expect(timed).toContain('>Time</th>')
  })

  it('scrolls inside its own frame, which the keyboard can reach', () => {
    expect(table([line({})])).toMatch(/<div[^>]*role="region"[^>]*tabindex="0"[^>]*data-trade-scroll/i)
  })
})

describe('the day’s fold', () => {
  const fold = (kinds: readonly CardKindId[]): string =>
    inRules(veiledRules(), createElement(DayTrades, { accountId: ACCOUNT, day: TODAY, cards: kinds.map((kind) => ({ kind })) }))

  it('opens folded and reads nothing: no table until he opens it', () => {
    const html = fold(['TRADE'])
    expect(html).toContain('data-day-trades')
    expect(html).toContain('This day’s closed trades')
    expect(html).not.toMatch(/<details[^>]*\sopen/)
    expect(html).not.toContain('<table')
  })

  it('is not drawn on a day holding no trade', () => {
    expect(fold(['NOTE'])).toBe('')
    expect(fold([])).toBe('')
  })
})
