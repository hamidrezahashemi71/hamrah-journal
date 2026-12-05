import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import type { DayResults } from '../../../shared/schemas/day-results.ts'
import { localDay } from '../../../shared/time.ts'
import { DayRulesContext, revealKey, type DayRulesState } from '../day-rules/dayRules.ts'
import { useMoneyHidden, useResultsView } from './moneyHidden.ts'

/**
 * **«کارنامهٔ روز» draws money only when it is positively allowed** (D-1158 on D-1142, D-1144) — through the real
 * `useBalanceVeil`: the balance ITSELF, on every day (a past day's balances work today's out), failing CLOSED while this
 * account's rules are on their way, failed or another account's; the header's eye lifts it.
 */
const MINE = 'acct-mine'
const TODAY = localDay()
const RULES: DayRulesToday = { day: TODAY, gate: null, balance_shown: true, day_end: null, missed_urge: null, first_touch_warning: '', pause: null, live_orders: 0, trading_day: null }
const rulesOf = (over: Partial<DayRulesState> = {}): DayRulesState => ({
  accountId: MINE, status: 'ready', today: RULES, unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined, ...over,
})
const HIDDEN_BY_RULE = rulesOf({ today: { ...RULES, balance_shown: false } })

function Probe() {
  return createElement('i', null, useMoneyHidden(MINE) ? 'hidden' : 'shown')
}
const money = (rules: DayRulesState, probe: () => ReturnType<typeof createElement> = Probe): string =>
  renderToStaticMarkup(createElement(DayRulesContext, { value: rules }, createElement(probe))).replace(/<[^>]+>/g, '')

/** A past day with money on every line that can carry it — what the box's own hook places. */
const PAST: DayResults = {
  day: '2026-11-24', currency: 'USD', trades: { n: 2, open_n: 0, ideas_n: 2 },
  closed: {
    n: 2, flat_n: 0, net: { net_minor: 7_685, r_hundredths: -142, r_n: 2 },
    wins: { n: 1, sum: { net_minor: 30_000, r_hundredths: 102, r_n: 1 }, per_trade: { net_minor: 30_000, r_hundredths: 102, r_n: 1 } },
    losses: { n: 1, sum: { net_minor: -22_315, r_hundredths: -244, r_n: 1 }, per_trade: { net_minor: -22_315, r_hundredths: -244, r_n: 1 } },
  },
  adherence: { yes: 2, partly: 0, no: 0, unanswered: 0 }, best: null,
  balance: { start_minor: 992_273, end_minor: 999_958, pnl_minor: 7_685, pnl_bp: 77, moved_otherwise: true },
}
/** The lines the box would place, by key, and whether its net carries money. */
function ViewProbe() {
  const { veiled, view } = useResultsView(MINE, PAST)
  const net = view?.lines.find((line) => line.key === 'net')
  const money = net?.key === 'net' && net.moneyMinor !== null ? 'net-money' : 'net-r'
  return createElement('i', null, [veiled ? 'hidden' : 'shown', money, ...(view?.lines ?? []).map((line) => line.key)].join(' '))
}

describe('the money of the day\'s results', () => {
  it('shows once this account\'s rules are read and say the balance shows', () => {
    expect(money(rulesOf())).toBe('shown')
  })

  it('is hidden while the rules are on their way, after they failed, and for another account\'s read', () => {
    expect(money(rulesOf({ status: 'loading', today: null }))).toBe('hidden')
    expect(money(rulesOf({ status: 'failed', today: null }))).toBe('hidden')
    expect(money(rulesOf({ accountId: 'acct-other' }))).toBe('hidden')
  })

  it('is hidden on EVERY day while today\'s balance is — the box asks of the balance itself, not of its day', () => {
    expect(money(HIDDEN_BY_RULE)).toBe('hidden')
  })

  it('places the box\'s lines under that same veil — a past day\'s too: no money, no balance, no moved line', () => {
    expect(money(HIDDEN_BY_RULE, ViewProbe)).toBe('hidden net-r trades outcomes net averages againstStart adherence')
    expect(money(rulesOf({ status: 'loading', today: null }), ViewProbe)).toBe('hidden net-r trades outcomes net averages againstStart adherence')
    expect(money(rulesOf(), ViewProbe)).toBe('shown net-money trades outcomes net averages balance moved adherence')
  })

  it('shows when he looks with the header\'s eye today, and under the test harness\'s pin', () => {
    expect(money(rulesOf({ today: { ...RULES, balance_shown: false }, revealed: new Set([revealKey(MINE, TODAY)]) }))).toBe('shown')
    expect(money(rulesOf({ status: 'loading', today: null, unveiled: true }))).toBe('shown')
  })
})
