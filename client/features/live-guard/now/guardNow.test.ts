import { describe, expect, it } from 'vitest'

import type { PropDrawdown } from '../../../../shared/live-guard/prop-drawdown.ts'
import type { BudgetStatus, GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../../shared/schemas/alert-event.ts'
import type { DayRulesToday } from '../../../../shared/schemas/day-mood.ts'
import { textOfNode } from '../collapse.ts'
import en from '../locale/en.ts'
import { guardNowOf, type GuardNowInput } from './guardNow.ts'

/**
 * **The guard's now, as data** (GUARD-BOX-1 §3.3, §4.1; D-1140): the four measures with figure, limit and state; set but
 * not read is `unknown`, never absent (A3); a stopped day puts the risk at the edge — E-6's own stop, lent to the status
 * (D-1148), R9's removal of orders not one; R1's fact, not said twice while E-6's R1 is the stop; with the balance hidden no
 * figure is money (A6); another account, absent, starting.
 */
const MINE = 'acct-mine'
type Watching = Extract<GuardStatus, { state: 'watching' }>
const ceiling = (used_minor: number, base_minor: number, limit_bp: number) => ({ limit_bp, base_minor, limit_minor: (limit_bp * base_minor) / 10_000, used_minor, room_minor: null })
const DRAWDOWN: PropDrawdown = {
  daily: { limit_bp: 500, setting: 'equity_sod', basis: { state: 'known', basis_minor: 1_000_000, from: 'balance' }, freeze: null, ceiling: ceiling(11_001, 1_000_000, 500) },
  total: { mode: 'static', ...ceiling(61_000, 1_000_000, 1_200) },
}
const BUDGET: BudgetStatus = {
  budget_minor: 30_000, halved: false, used: { state: 'known', open_risk_minor: 2_500, used_minor: 7_500 },
  lock: { state: 'active', trigger_minor: 20_000, level_minor: 10_000, secured: { state: 'known', secured_minor: 12_000 } },
}
const watching = (over: Partial<Watching> = {}): Watching => ({
  state: 'watching', account_id: MINE, login: 53_270_668, at: '2026-12-04T15:26:00+03:30', broker_day: '2026-12-04', unavailable: [], unpriced: [],
  scale_differs: [], no_recorder: [], budget: BUDGET, sizing: null,
  prop: { basis: 'balance_sod', basis_minor: 1_000_000, open_risk: { limit_bp: 200, limit_minor: 20_000, used: { state: 'known', open_risk_minor: 6_000 } }, floating: null, floating_minor: -2_000 },
  prop_drawdown: DRAWDOWN, trades: { n: 1, max: 2 }, day_pnl_minor: -5_000, balance_at_day_start_minor: 1_000_000,
  reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false }, ...over,
})
const RULES: DayRulesToday = { day: '2026-12-04', gate: null, balance_shown: true, day_end: null, missed_urge: null, first_touch_warning: '', pause: null, live_orders: 0, trading_day: null }
const input = (over: Partial<GuardNowInput> = {}): GuardNowInput => ({
  status: watching(), accountId: MINE, currency: 'USD', veiled: false, rules: RULES, alerts: [], pause: null, noInstrument: false,
  condition: null, survive: null, ruleFindings: null, ...over,
})
const now = (over: Partial<GuardNowInput> = {}) => guardNowOf(input(over), en)

describe('the four measures', () => {
  it('says each with its figure, its limit and its state, in order — money once, its code at the end', () => {
    expect(now().measures).toEqual([
      { key: 'left', state: 'calm', figure: '225.00', limit: '300.00 USD' },
      { key: 'trades', state: 'near', figure: '1', limit: '2' },
      { key: 'daily', state: 'calm', figure: '1.2 %', limit: '5 %' },
      { key: 'total', state: 'near', figure: '6.1 %', limit: '12 %' },
    ])
  })

  it('draws no line for what he has not set: no most of trades, no budget, no prop ceilings', () => {
    const none = now({ status: watching({ trades: null, budget: null, prop_drawdown: null }) })
    expect(none.measures).toEqual([])
    expect(none.rail).toEqual({ shows: 'none' })
    expect(now({ status: watching({ budget: { ...BUDGET, budget_minor: null } }) }).measures.map((one) => one.key)).toEqual(['trades', 'daily', 'total'])
  })

  it('says a risk used that cannot be told as «؟», in the warning state, the limit still said', () => {
    const unknown = now({ status: watching({ budget: { ...BUDGET, used: { state: 'unknown', reason: 'no-stop' } } }) })
    expect(unknown.measures[0]).toEqual({ key: 'left', state: 'unknown', figure: null, limit: '300.00 USD' })
    expect(unknown.rail).toEqual({ shows: 'unknown' })
  })

  it('says what is set but was not read as unknown — never a line that disappears (A3)', () => {
    const unread = now({ status: watching({ budget: null, trades: null, prop_drawdown: null, unavailable: ['R6', 'R9', 'R30', 'R31'] }) })
    expect(unread.measures).toEqual([
      { key: 'left', state: 'unknown', figure: null, limit: null },
      { key: 'trades', state: 'unknown', figure: null, limit: null },
      { key: 'daily', state: 'unknown', figure: null, limit: null },
      { key: 'total', state: 'unknown', figure: null, limit: null },
    ])
    expect(unread.rail).toEqual({ shows: 'unknown' })
    const noBasis = now({ status: watching({ prop_drawdown: { ...DRAWDOWN, daily: { ...DRAWDOWN.daily!, ceiling: null } } }) })
    expect(noBasis.measures[2]).toEqual({ key: 'daily', state: 'unknown', figure: null, limit: '5 %' })
  })

  it('takes the edge from the printed figure: 240.00 used of 300.00 is the edge, 239.99 near', () => {
    const at = (used_minor: number) => now({ status: watching({ budget: { ...BUDGET, used: { state: 'known', open_risk_minor: 0, used_minor } } }) })
    expect(at(24_000).measures[0]).toMatchObject({ state: 'edge', figure: '60.00' })
    expect(at(23_999).measures[0]).toMatchObject({ state: 'near', figure: '60.01' })
    expect(at(36_000).measures[0]).toMatchObject({ state: 'edge', figure: '-60.00' })
  })
})

describe('the stop, the pause and R1\'s fact', () => {
  it('puts the risk left at the edge on a stopped day, and leaves the drawdowns their own states', () => {
    // GUARD-READ-1 (D-1148): the stop is E-6's own, lent to the status — no longer the day rules' mood gate read here.
    const stopped = now({ status: watching({ day_gate: { rule: 'R29', mood: 'ANGRY' } }) })
    expect(stopped.stop).toEqual({ rule: 'R29', mood: 'ANGRY' })
    expect(stopped.measures.map((one) => [one.key, one.state])).toEqual([['left', 'edge'], ['trades', 'near'], ['daily', 'calm'], ['total', 'near']])
    expect(stopped.rail).toEqual({ shows: 'share', share: 75, state: 'edge' })
    expect(now({ status: watching({ trades: { n: 2, max: 2 }, day_gate: { rule: 'R6', n: 2, max: 2 } }) }).stop).toEqual({ rule: 'R6', n: 2, max: 2 })
  })

  it('says R9 — E-6 removing orders — without putting the risk or the rail at the edge: it is no stopped day', () => {
    const removing = now({ status: watching({ day_gate: { rule: 'R9' } }) })
    expect(removing.stop).toEqual({ rule: 'R9' })
    expect(removing.measures[0]).toMatchObject({ key: 'left', state: 'calm' })
    expect(removing.rail).toEqual({ shows: 'share', share: 75, state: 'calm' })
  })

  it('says R1 once: while E-6\'s own R1 stops the day, its 100 % row\'s fact is not said again', () => {
    const row: AlertEvent = {
      id: 'r1-100', account_id: MINE, rule: 'R1', level: 3, subject: '', step: 100, broker_day: '2026-12-04', broker_time: '2026-12-04T13:00:00',
      day: '2026-12-04', occurred_at: '2026-12-04T14:30:00+03:30', measured: {},
    }
    const stopped = now({ status: watching({ day_gate: { rule: 'R1' } }), alerts: [row] })
    expect(stopped.stop).toEqual({ rule: 'R1' })
    expect(stopped.limitReached).toBe(false)
    expect(now({ status: watching({ day_gate: null }), alerts: [row] }).limitReached).toBe(true)
  })

  it('never turns a risk that cannot be told into the edge on a stopped day — it stays unknown, as the rail says (C4 note 2)', () => {
    const unread: BudgetStatus = { ...BUDGET, used: { state: 'unknown', reason: 'no-stop' } }
    const stopped = now({ status: watching({ budget: unread }), rules: { ...RULES, day_end: { ended_by: 'MANUAL', at: '2026-12-04T10:00:00.000Z', note: null } } })
    expect(stopped.stop).toEqual({ rule: 'DAY_END' })
    expect(stopped.measures[0]).toMatchObject({ key: 'left', state: 'unknown', figure: null })
    expect(stopped.rail).toEqual({ shows: 'unknown' })
  })

  it('says the pause in PAUSE-1\'s own words, handed in', () => {
    expect(now({ pause: 'Paused until 14:30 broker' }).pause).toBe('Paused until 14:30 broker')
  })

  it('says R1\'s fact for this broker day\'s 100 % row only', () => {
    const row = (step: number, broker_day: string): AlertEvent => ({
      id: `r1-${String(step)}`, account_id: MINE, rule: 'R1', level: 3, subject: '', step, broker_day, broker_time: `${broker_day}T22:00:00`,
      day: '2026-12-04', occurred_at: '2026-12-04T00:30:00+03:30', measured: {},
    })
    expect(now({ alerts: [row(75, '2026-12-04')] }).limitReached).toBe(false)
    expect(now({ alerts: [row(100, '2026-12-03')] }).limitReached).toBe(false)
    expect(now({ alerts: [row(100, '2026-12-04')] }).limitReached).toBe(true)
  })
})

describe('with the balance hidden', () => {
  it('says no figure that is money — the risk in tenths of the day\'s start, the lock in %, the rail\'s share', () => {
    const veiled = now({ veiled: true })
    expect(veiled.measures[0]).toEqual({ key: 'left', state: 'calm', figure: '2.2 %', limit: '3.0 %' })
    expect(veiled.rail).toEqual({ shows: 'share', share: 75, state: 'calm' })
    const said = [...veiled.measures.flatMap((one) => [one.figure, one.limit]), textOfNode(veiled.riskSentence), ...veiled.small.map((one) => textOfNode(one.line))].join(' | ')
    expect(said).not.toContain('USD')
    expect(said).not.toMatch(/\d,?\d{3}\.\d{2}|\d+\.\d{2}(?! ?%)/)
    expect(textOfNode(veiled.small.find((one) => one.key === 'lock')?.line)).toContain('%')
  })

  it('rounds the risk used UP in the tooltip\'s sentence — 75.00 of 10,000.00 is 0.8 %, never 0.7 % (A6)', () => {
    expect(textOfNode(now({ veiled: true }).riskSentence)).toBe('Daily risk budget 3.0 % · used 0.8 % · left 2.2 %.')
    expect(textOfNode(now().riskSentence)).toBe('Daily risk budget 300.00 USD · used 75.00 USD · left 225.00 USD.')
  })

  it('makes the line and its sentence add up: the budget down, the used up, what is left their difference (C4 note 4)', () => {
    // 3 % of 1,234,567: 37,037 of a day start that makes it 2.99999 % — «2.9 %»; 17,840 used is 1.445 % — «1.5 %», so «1.4 %» left.
    const odd = now({ veiled: true, status: watching({ balance_at_day_start_minor: 1_234_567, budget: { ...BUDGET, budget_minor: 37_037, used: { state: 'known', open_risk_minor: 0, used_minor: 17_840 } } }) })
    expect(odd.measures[0]).toEqual({ key: 'left', state: 'near', figure: '1.4 %', limit: '2.9 %' })
    expect(textOfNode(odd.riskSentence)).toBe('Daily risk budget 2.9 % · used 1.5 % · left 1.4 %.')
  })

  it('rounds what the lock\'s stops must keep UP — 12.5 of 1,000 is 1.3 %, so 1.21 % kept never reads as all of it (C4 note 1)', () => {
    const lock = (secured: NonNullable<BudgetStatus['lock']>['secured']) => {
      const budget: BudgetStatus = { ...BUDGET, lock: { state: 'active', trigger_minor: 20_000, level_minor: 12_500, secured } }
      return textOfNode(now({ veiled: true, status: watching({ budget }) }).small.find((one) => one.key === 'lock')?.line)
    }
    expect(lock({ state: 'known', secured_minor: 12_100 })).toBe('Profit lock is on: no new entries. Your stops keep 1.2 % of 1.3 %.')
    expect(lock({ state: 'unknown', reason: 'no-stop' })).toBe('Profit lock is on: no new entries. Your stops must keep 1.3 %.')
  })

  it('states a share from the printed tenths: 2.2 % left of 3.0 % is calm, 1.5 % of 3.0 % near', () => {
    const left = (used_minor: number) => now({ veiled: true, status: watching({ budget: { ...BUDGET, used: { state: 'known', open_risk_minor: 0, used_minor } } }) }).measures[0]
    expect(left(14_999)).toMatchObject({ figure: '1.5 %', state: 'near' })
    expect(left(14_000)).toMatchObject({ figure: '1.6 %', state: 'calm' })
  })
})

describe('the guard\'s sentence and its two words', () => {
  it('watching his account: §40\'s sentence, «زیر نظر» with the time', () => {
    const watched = now()
    expect(watched.status?.state).toBe('watching')
    expect(textOfNode(watched.status?.line)).toContain('Live guard is watching MetaTrader')
    expect(watched.word).toEqual({ key: 'watching', at: '15:26' })
  })

  it('another account: the sentence alone — no figures, the rail\'s drawing alone', () => {
    const other = now({ status: watching({ account_id: 'acct-other' }) })
    expect(other.measures).toEqual([])
    expect(other.rail).toEqual({ shows: 'none' })
    expect(other.word).toEqual({ key: 'otherAccount' })
    expect(other.status?.line).toBe(en.guard.otherAccount)
    expect(other.small).toEqual([])
  })

  it('each way of not watching has its two words; a guard that is off says nothing', () => {
    expect(now({ status: { state: 'starting' } }).word).toEqual({ key: 'starting' })
    expect(now({ status: { state: 'absent', reason: 'connector' } }).word).toEqual({ key: 'notRunning' })
    expect(now({ status: { state: 'absent', reason: 'terminal' } }).word).toEqual({ key: 'waiting' })
    expect(now({ status: { state: 'clock' } }).word).toEqual({ key: 'waiting' })
    expect(now({ status: { state: 'unbound', login: 1 } }).word).toEqual({ key: 'idle' })
    expect(now({ status: { state: 'unreadable' } }).word).toEqual({ key: 'notRunning' })
    expect(now({ status: { state: 'off' } })).toMatchObject({ word: null, status: null, measures: [], rail: { shows: 'none' } })
    expect(now({ status: null })).toMatchObject({ word: null, status: null, measures: [] })
  })

  it('leaves the clock\'s sentence to the line above when there is no instrument to sample it (TERM-1)', () => {
    expect(now({ status: { state: 'clock' }, noInstrument: true }).status).toBeNull()
    expect(now({ status: { state: 'clock' } }).status?.line).toBe(en.guard.clock)
  })
})

describe('the small lines', () => {
  it('come in §2.2\'s order, each with the marker the specs read it by', () => {
    const all = now({
      status: watching({ budget: { ...BUDGET, halved: true }, day_basis: 'opening', no_recorder: ['R17'], reader: 'never', calendar: 'stale' }),
      survive: { line: ['Tomorrow? Yes'], state: 'yes', hint: 'why' }, condition: { condition: 'TOUCH', line: 'touched' }, ruleFindings: 'Rules: 1 conflict',
    })
    expect(all.small.map((one) => [one.key, one.marker])).toEqual([
      ['prop', ['data-prop', '']], ['lock', null], ['survive', ['data-survive', 'yes']], ['halved', null], ['opening', null], ['connector-only', null],
      ['phone', ['data-phone', 'never']], ['calendar-stale', ['data-lookout', 'calendar-stale']], ['condition', ['data-plan-condition', 'TOUCH']],
      ['rules', ['data-rule-findings', '']],
    ])
  })
})
