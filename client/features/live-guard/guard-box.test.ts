import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { BudgetStatus, GuardStatus } from '../../../shared/live-guard/status.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import type { ReadMark } from '../mt-read/index.ts'
import { MtReadContext, type MtRead } from '../mt-read/MtReadScope.tsx'
import { RailFigure } from './GuardBox.tsx'
import { FaintPairs } from './GuardLine.tsx'
import { GuardNow } from './GuardNow.tsx'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { guardNowOf, type GuardNowInput, type Rail } from './now/guardNow.ts'

/**
 * **The guard's now, drawn** (GUARD-BOX-1 §2.2, §4.1; D-1141) — static markup, as every component test here (D-034): the
 * rail's figure in its state; the floating figure not emphasised; the lines in their order; with the balance hidden, no
 * currency code and no money figure in the box or the disclosure (one component, `GuardNow`, for both); «وضعیت روز»'s faint
 * line — faint, colour only at the edge, never the pause the end row under it says.
 */
const MINE = 'acct-mine'
type Watching = Extract<GuardStatus, { state: 'watching' }>
const BUDGET: BudgetStatus = {
  budget_minor: 30_000, halved: true, used: { state: 'known', open_risk_minor: 2_500, used_minor: 7_500 },
  lock: { state: 'waiting', trigger_minor: 20_000, level_minor: 10_000, secured: { state: 'known', secured_minor: 0 } },
}
const watching: Watching = {
  state: 'watching', account_id: MINE, login: 53_270_668, at: '2026-12-04T15:26:00+03:30', broker_day: '2026-12-04', unavailable: [], unpriced: [],
  scale_differs: [], no_recorder: [], budget: BUDGET, sizing: null, trades: { n: 1, max: 2 }, day_pnl_minor: -5_000, balance_at_day_start_minor: 1_000_000,
  prop: { basis: 'balance_sod', basis_minor: 1_000_000, open_risk: { limit_bp: 200, limit_minor: 20_000, used: { state: 'known', open_risk_minor: 6_000 } }, floating: { limit_bp: 200, limit_minor: 20_000, loss_minor: 2_000 }, floating_minor: -2_000 },
  prop_drawdown: {
    daily: { limit_bp: 500, setting: 'equity_sod', basis: { state: 'known', basis_minor: 1_000_000, from: 'balance' }, freeze: null, ceiling: { limit_bp: 500, base_minor: 1_000_000, limit_minor: 50_000, used_minor: 11_001, room_minor: null } },
    total: { mode: 'static', limit_bp: 1_200, base_minor: 1_000_000, limit_minor: 120_000, used_minor: 61_000, room_minor: null },
  },
  reader: 'never', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
}
const RULES: DayRulesToday = { day: '2026-12-04', gate: null, balance_shown: true, day_end: null, missed_urge: null, first_touch_warning: '', pause: null, live_orders: 0, trading_day: null }
const input = (over: Partial<GuardNowInput> = {}): GuardNowInput => ({
  status: watching, accountId: MINE, currency: 'USD', veiled: false, rules: RULES, alerts: [], pause: null, noInstrument: false,
  condition: null, survive: null, ruleFindings: null, ...over,
})
const drawn = (over: Partial<GuardNowInput> = {}): string => renderToStaticMarkup(createElement(GuardNow, { now: guardNowOf(input(over), en), words: en, host: 'box' }))
const rail = (one: Rail): string => renderToStaticMarkup(createElement(RailFigure, { rail: one, words: en }))
const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')

describe('the rail', () => {
  it('shows the risk left as a share of the budget, in its state, its mark named by the state\'s word', () => {
    expect(rail({ shows: 'share', share: 75, state: 'calm' })).toContain('data-guard-rail="calm"')
    expect(text(rail({ shows: 'share', share: 75, state: 'calm' }))).toBe('75%')
    expect(rail({ shows: 'share', share: 75, state: 'calm' })).not.toContain('data-state-mark')
    expect(rail({ shows: 'share', share: 40, state: 'near' })).toContain('data-state-mark="near"')
    expect(rail({ shows: 'share', share: 40, state: 'near' })).toContain('aria-label="near its limit"')
    expect(rail({ shows: 'share', share: -20, state: 'edge' })).toContain('<bdi dir="ltr">−20%</bdi>')
    expect(rail({ shows: 'share', share: -20, state: 'edge' })).toContain('aria-label="at its limit"')
  })

  it('says «?» in the warning state when the risk used cannot be told, and nothing with no budget set', () => {
    expect(rail({ shows: 'unknown' })).toContain('data-guard-rail="unknown"')
    expect(text(rail({ shows: 'unknown' }))).toBe('?')
    expect(rail({ shows: 'none' })).toBe('')
  })

  it('says it «؟» in Farsi (§160 row 4, approved), isolated, its mark named in Farsi', () => {
    const farsi = renderToStaticMarkup(createElement(RailFigure, { rail: { shows: 'unknown' }, words: fa }))
    expect(farsi).toContain('<bdi dir="ltr">؟</bdi>')
    expect(farsi).toContain('aria-label="نامعلوم"')
  })
})

describe('the box\'s lines', () => {
  it('come in order: the stop, the pause, R1\'s fact, the sentence, the four measures, the small lines', () => {
    const markup = drawn({ rules: { ...RULES, day_end: { ended_by: 'MANUAL', at: '2026-12-04T10:00:00.000Z', note: null } }, pause: 'Paused until 14:30 broker',
      alerts: [{ id: 'r1', account_id: MINE, rule: 'R1', level: 3, subject: '', step: 100, broker_day: '2026-12-04', broker_time: '2026-12-04T13:00:00', day: '2026-12-04', occurred_at: '2026-12-04T14:30:00+03:30', measured: {} }] })
    const order = ['data-guard-stop="DAY_END"', 'data-guard-pause', 'data-guard-limit-reached', 'data-guard="watching"', 'data-measure="left"', 'data-measure="trades"',
      'data-measure="daily"', 'data-measure="total"', 'data-prop=""', 'data-phone="never"'].map((marker) => markup.indexOf(marker))
    expect(order.every((at) => at >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(text(markup)).toContain('Day ended')
    expect(text(markup)).toContain('The daily loss limit was reached today')
  })

  it('says E-6\'s R1 and R9 in their own words (§163 rows 6–7): R1 a stopped day, R9 the orders it removes', () => {
    const r1 = drawn({ status: { ...watching, day_gate: { rule: 'R1' } } })
    expect(r1).toContain('data-guard-stop="R1"')
    expect(text(r1)).toContain('Day stopped — daily loss limit')
    const r9 = drawn({ status: { ...watching, day_gate: { rule: 'R9' } } })
    expect(r9).toContain('data-guard-stop="R9"')
    expect(text(r9)).toContain('Orders being removed — their risk is more than the budget left')
    expect(text(r9)).not.toContain('Day stopped')
  })

  it('draws «خواندن دوباره» as a button in the box and the disclosure — its words alone in the tooltip (D-1148)', () => {
    const read: MtRead = {
      read: { shows: 'read', at: '2026-12-04T15:26:05+03:30', fresh: true, ageMs: 2_000 },
      change: { known: true, last: null },
      again: { says: { says: 'reading' }, press: () => undefined },
    }
    const host = (one: 'box' | 'disclosure' | 'tooltip'): string => renderToStaticMarkup(createElement(LanguageContext.Provider, { value: 'en' },
      createElement(MtReadContext.Provider, { value: read }, createElement(GuardNow, { now: guardNowOf(input(), en), words: en, host: one }))))
    for (const one of ['box', 'disclosure'] as const) {
      expect(host(one)).toMatch(/<button type="button"[^>]*title="Reads everything from MetaTrader again now — positions, orders and today’s deals"/)
      expect(text(host(one))).toContain('Read againReading…')
    }
    expect(host('tooltip')).not.toContain('<button')
    expect(text(host('tooltip'))).toContain('Reading…')
    expect(text(host('tooltip'))).not.toContain('Read again')
  })

  it('draws each measure as pairs — name, figure, «of» limit — with the marker the specs read', () => {
    const markup = drawn()
    expect(markup).toMatch(/data-measure="left" data-measure-state="calm" data-budget="" title="Daily risk budget 300\.00 USD · used 75\.00 USD · left 225\.00 USD\."/)
    expect(text(markup)).toContain('Risk left 225.00 of 300.00 USD')
    expect(text(markup)).toContain('Trades 1 of 2')
    expect(text(markup)).toContain('Daily drawdown 1.2 % of 5 %')
    expect(text(markup)).toContain('Total drawdown 6.1 % of 12 %')
    expect(markup).toContain('data-trades="near"')
    expect(markup).toContain('data-prop-ceilings="total"')
    expect(markup).toContain('<bdi dir="ltr">225.00</bdi>')
  })

  it('never emphasises the floating figure: it is a small line, not a measure', () => {
    const markup = drawn()
    const prop = markup.slice(markup.indexOf('<p', markup.lastIndexOf('<p', markup.indexOf('data-prop=""'))))
    expect(prop.startsWith('<p') && !prop.slice(0, prop.indexOf('>')).includes('data-measure')).toBe(true)
    expect(text(markup)).toContain('floating −0.2% of 2%')
    expect([...markup.matchAll(/data-measure="/g)]).toHaveLength(4)
  })
})

describe('with the balance hidden', () => {
  it('has no currency code and no money figure — the box and the disclosure draw this one component', () => {
    const markup = drawn({ veiled: true })
    expect(markup).not.toContain('USD')
    expect(text(markup)).not.toMatch(/\d+\.\d{2}(?! ?%)/)
    expect(text(markup)).toContain('Risk left 2.2 % of 3.0 %')
    expect(markup).toContain('used 0.8 %')
  })
})

describe('«وضعیت روز»\'s faint line', () => {
  const faint = (over: Partial<GuardNowInput> = {}): string => renderToStaticMarkup(createElement(FaintPairs, { now: guardNowOf(input(over), en), words: en, read: null }))
  const nearBudget: BudgetStatus = { ...BUDGET, used: { state: 'known', open_risk_minor: 0, used_minor: 18_000 } }

  it('says the risk left as the rail\'s share, the trades of their most, the guard in two words — and not the pause', () => {
    const line = text(faint({ pause: 'Paused until 14:30 broker' }))
    expect(line).toMatch(/^Risk left 75 % Trades 1 of 2 Watching \d\d:\d\d$/)
    expect(text(faint({ status: { ...watching, budget: null, trades: null } }))).toMatch(/^Watching \d\d:\d\d$/)
    expect(text(faint({ status: { state: 'starting' } }))).toBe('Starting')
  })

  it('is faint while near: no danger ink, no mark — colour only at the edge', () => {
    const near = faint({ status: { ...watching, budget: nearBudget } })
    expect(near).toContain('data-faint-state="near"')
    expect(near).not.toContain('_faintEdge_')
    expect(near).not.toContain('data-state-mark')
    const edge = faint({ status: { ...watching, budget: { ...BUDGET, used: { state: 'known', open_risk_minor: 0, used_minor: 27_000 } }, trades: { n: 2, max: 2 } } })
    expect([...edge.matchAll(/_faintEdge_/g)]).toHaveLength(2)
    expect([...edge.matchAll(/data-state-mark="edge"/g)]).toHaveLength(2)
  })

  it('says «?» for a risk used it cannot tell, faint', () => {
    const unknown = faint({ status: { ...watching, budget: { ...BUDGET, used: { state: 'unknown', reason: 'no-stop' } } } })
    expect(text(unknown)).toMatch(/^Risk left \? Trades/)
    expect(unknown).not.toContain('_faintEdge_')
  })

  it('keeps the trades when their most is set but today\'s deals are not read — «?», never dropped (A3; C4 note 5)', () => {
    const unread = faint({ status: { ...watching, trades: null, unavailable: ['R6'] } })
    expect(text(unread)).toMatch(/^Risk left 75 % Trades \? Watching \d\d:\d\d$/)
    expect(unread).toContain('data-faint-state="unknown"')
  })
})

describe('the faint line\'s time wears the last read\'s state (the owner, 2026-12-04, decision 3; D-1145)', () => {
  const faint = (over: Partial<GuardNowInput>, read: ReadMark | null): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'en' },
    createElement(FaintPairs, { now: guardNowOf(input(over), en), words: en, read })))
  const edgeDay: Partial<GuardNowInput> = { status: { ...watching, budget: { ...BUDGET, used: { state: 'known', open_risk_minor: 0, used_minor: 27_000 } }, trades: { n: 2, max: 2 } } }

  it('fresh: the time faint, as the line — no rust, no mark', () => {
    const line = faint({}, 'fresh')
    expect(line).toContain('data-faint-read="fresh"')
    expect(line).not.toContain('_faintStale_')
    expect(line).not.toContain('data-faint-read-mark')
  })

  it('past 20 s, or after waking: the time in the last read\'s rust, its ⚠ named — the words unchanged', () => {
    const line = faint({}, 'stale')
    expect(line).toMatch(/data-faint-read="stale"[^>]*>Watching <span class="[^"]*_faintStale_[^"]*"><svg[^>]*aria-label="not current"[^>]*data-faint-read-mark/)
    expect([...line.matchAll(/_faintStale_/g)]).toHaveLength(1)
    expect([...line.matchAll(/data-faint-read-mark/g)]).toHaveLength(1)
    expect(text(line)).toBe(text(faint({}, 'fresh')))
  })

  it('MetaTrader not answering: no time is read — the word in its place wears the rust and the mark', () => {
    for (const reason of ['connector', 'terminal'] as const) {
      const line = faint({ status: { state: 'absent', reason } }, 'silent')
      expect(line).toMatch(/data-faint-read="silent"><span class="[^"]*_faintStale_[^"]*"><svg[^>]*aria-label="not current"/)
      expect(text(line)).toBe(reason === 'connector' ? 'Not running' : 'Waiting')
    }
    expect(faint({ status: { state: 'unreadable' } }, 'silent')).toContain('_faintStale_')
  })

  it('the edge keeps its own ink: only the time is the read\'s', () => {
    const line = faint(edgeDay, 'stale')
    expect([...line.matchAll(/_faintEdge_/g)]).toHaveLength(2)
    expect([...line.matchAll(/_faintStale_/g)]).toHaveLength(1)
  })

  it('while the guard is quiet, or nothing is read: no rust, no mark', () => {
    const quiet = faint({ status: { state: 'starting' } }, 'quiet')
    expect(quiet).toContain('data-faint-read="quiet"')
    expect(quiet).not.toContain('_faintStale_')
    const none = faint({}, null)
    expect(none).not.toContain('data-faint-read')
    expect(none).not.toContain('_faintStale_')
  })
})
