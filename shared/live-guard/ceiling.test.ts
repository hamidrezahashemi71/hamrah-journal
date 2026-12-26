import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../broker-day.ts'
import { ceilingsOf, type Ceiling, type Ceilings } from './ceiling.ts'
import { CEILING_CASES, ceilingInputOf, type CaseTrade, type CeilingCase } from './fixtures/ceiling-cases.ts'
import type { GuardFacts } from './facts.ts'

/**
 * SIZE-CEIL-1 (D-1252): the ceiling's own rules, by hand. What the chat's script answers on the same cases is
 * `ceiling.protocol.test.ts`'s; here are the settings the script does not have, and which reason wins.
 */
const DAY = brokerMidnight('2026-12-26')
const caseOf = (id: string): CeilingCase => {
  const one = CEILING_CASES.find((each) => each.id === id)
  if (one === undefined) throw new Error(`no case ${id}`)
  return one
}
function judge(one: CeilingCase, settings: Partial<GuardFacts['settings']> = {}, limits: Partial<GuardFacts['limits']> = {}): Ceilings {
  const input = ceilingInputOf(one, DAY)
  return ceilingsOf({ ...input, facts: { ...input.facts, settings: { ...input.facts.settings, ...settings }, limits: { ...input.facts.limits, ...limits } } })
}
const of = (ceilings: Ceilings, symbol: string): Ceiling | undefined => ceilings.symbols.find((one) => one.symbol === symbol)
const loss = (symbol: 'XAUUSD' | 'US500', at: string, net_minor: number): CaseTrade =>
  ({ symbol, direction: 'LONG', opened: '08:00:00', closed: { at, net_minor, r_hundredths: Math.round(net_minor / 100) }, risk_minor: 10_000, commission_minor: 0 })
const day = (...trades: CaseTrade[]): CeilingCase => ({ id: 'x', what: 'x', trades })

describe('the ceiling of a new plan', () => {
  it('names one ceiling per instrument, in the account’s order, with its money and its share', () => {
    expect(judge(caseOf('CEIL 01'))).toEqual({
      day_losses: [], closes_without_card: 0, day_stop_at: null,
      symbols: [
        { symbol: 'XAUUSD', state: 'SIZED', money_minor: 10_000, bp: 100, limit: 'FRAME', no_plan: null, unknown: null, week_r_hundredths: null },
        { symbol: 'US500', state: 'SIZED', money_minor: 5_000, bp: 50, limit: 'FRAME', no_plan: null, unknown: null, week_r_hundredths: null },
      ],
    })
  })

  // The plan's third case as it was written: two symbols' losses are two events, so only with the stop off does a room answer.
  it('is bound by the account’s room on two symbols’ losses, once the day stop is off', () => {
    const both = day(loss('XAUUSD', '09:00:00', -14_000), loss('US500', '10:00:00', -14_000))
    expect(judge(both).symbols.map((one) => one.no_plan)).toEqual(['DAY_STOP', 'DAY_STOP'])
    expect(judge(both, { day_stop_losses: null }).symbols).toMatchObject([
      { state: 'SIZED', money_minor: 1_000, bp: 10, limit: 'SYMBOL_DAY' }, { state: 'SIZED', money_minor: 1_000, bp: 10, limit: 'SYMBOL_DAY' },
    ])
    const more = day(loss('XAUUSD', '09:00:00', -14_500), loss('US500', '10:00:00', -13_500))
    expect(of(judge(more, { day_stop_losses: null }, { daily_loss_max_bp: 290 }), 'US500')).toMatchObject({ state: 'SIZED', money_minor: 1_000, bp: 10, limit: 'ACCOUNT_DAY' })
  })

  it('is measured on the day’s start, not on the balance now', () => {
    expect(of(judge(day(loss('US500', '09:00:00', -10_000))), 'XAUUSD')).toMatchObject({ money_minor: 10_000, bp: 100, limit: 'FRAME' })
  })

  it('has no term from a cap he has not set', () => {
    expect(of(judge(caseOf('CEIL 04'), { prop_open_risk_max_bp: null }), 'XAUUSD')).toMatchObject({ state: 'SIZED', limit: 'FRAME', bp: 100 })
    expect(of(judge(caseOf('CEIL D3'), { prop_open_risk_max_bp: null }), 'XAUUSD')).toMatchObject({ state: 'SIZED', limit: 'FRAME' })
  })

  it('is a plan at the least exactly, none one cent below it, and at nothing none even with the least off', () => {
    const at = (net: number, settings: Partial<GuardFacts['settings']> = {}) => of(judge(day(loss('XAUUSD', '09:00:00', net)), settings), 'XAUUSD')
    expect(at(-14_000)).toMatchObject({ state: 'SIZED', bp: 10 })
    expect(at(-14_001)).toMatchObject({ state: 'NO_PLAN', no_plan: 'BELOW_MIN', bp: 9 })
    expect(at(-14_001, { plan_min_bp: null })).toMatchObject({ state: 'SIZED', money_minor: 999 })
    expect(at(-15_000, { plan_min_bp: null })).toMatchObject({ state: 'NO_PLAN', no_plan: 'BELOW_MIN', money_minor: 0 })
    expect(at(-18_000)).toMatchObject({ state: 'NO_PLAN', money_minor: -3_000, bp: -30 })
  })

  it('says the day stop before a used-up room, and that before the weekly kill', () => {
    const killed = { week_kill_r_hundredths: 100 }
    expect(of(judge(day(loss('XAUUSD', '09:00:00', -16_000), loss('XAUUSD', '10:00:00', -1_000)), killed), 'XAUUSD')).toMatchObject({ no_plan: 'DAY_STOP' })
    expect(of(judge(day(loss('XAUUSD', '09:00:00', -16_000)), killed), 'XAUUSD')).toMatchObject({ no_plan: 'BELOW_MIN', week_r_hundredths: -160 })
    expect(of(judge(day(loss('XAUUSD', '09:00:00', -12_000)), killed), 'XAUUSD')).toMatchObject({ no_plan: 'WEEK_KILL', bp: 30 })
    expect(of(judge(day(loss('XAUUSD', '09:00:00', -12_000)), { week_kill_r_hundredths: null }), 'XAUUSD')).toMatchObject({ state: 'SIZED' })
  })

  // What is known already refuses: an open risk nobody can read could only take more off.
  it('says no plan from what it knows, before it says that it does not know', () => {
    const unread: CaseTrade = { symbol: 'XAUUSD', direction: 'LONG', opened: '08:00:00', risk_minor: null, commission_minor: 0 }
    expect(judge(day(unread, loss('XAUUSD', '09:00:00', -14_500))).symbols).toMatchObject([{ no_plan: 'BELOW_MIN' }, { state: 'UNKNOWN', unknown: 'OPEN_RISK_UNKNOWN', bp: null, money_minor: null }])
    expect(judge(day(unread, loss('XAUUSD', '09:00:00', -100), loss('XAUUSD', '10:00:00', -100))).symbols.map((one) => one.no_plan)).toEqual(['DAY_STOP', 'DAY_STOP'])
  })

  // His ruling of 2026-12-26 (FOUND 4): a close with no card is a loss nobody has counted — never an open day.
  describe('with a close of today that no card holds', () => {
    const without = (one: CeilingCase, symbols: readonly string[], settings: Partial<GuardFacts['settings']> = {}): Ceilings => {
      const input = ceilingInputOf(one, DAY)
      return ceilingsOf({ ...input, withoutCard: symbols.map((symbol) => ({ symbol })), facts: { ...input.facts, settings: { ...input.facts.settings, ...settings } } })
    }

    it('does not know the day stop, on any symbol', () => {
      expect(without(caseOf('CEIL 01'), ['XAUUSD'])).toMatchObject({
        closes_without_card: 1, day_stop_at: null,
        symbols: [{ state: 'UNKNOWN', unknown: 'CLOSE_WITHOUT_CARD', money_minor: null }, { state: 'UNKNOWN', unknown: 'CLOSE_WITHOUT_CARD', money_minor: null }],
      })
    })

    it('does not know that symbol’s week, and says no R for it', () => {
      const lost = day({ ...loss('XAUUSD', '09:00:00', -41_000), daysBefore: 1 }, { ...loss('US500', '09:00:00', -1_000), daysBefore: 1 })
      expect(judge(lost).symbols).toMatchObject([{ no_plan: 'WEEK_KILL', week_r_hundredths: -410 }, { state: 'SIZED', week_r_hundredths: -10 }])
      expect(without(lost, ['XAUUSD'], { day_stop_losses: null }).symbols).toMatchObject([
        { state: 'UNKNOWN', unknown: 'CLOSE_WITHOUT_CARD', week_r_hundredths: null }, { state: 'SIZED', week_r_hundredths: -10 },
      ])
      expect(without(lost, ['US500']).symbols).toMatchObject([{ no_plan: 'WEEK_KILL', week_r_hundredths: -410 }, { state: 'UNKNOWN', week_r_hundredths: null }])
    })

    it('still says what the cards already prove: a day that ended, a room used up', () => {
      expect(without(caseOf('CEIL 07b'), ['XAUUSD']).symbols.map((one) => one.no_plan)).toEqual(['DAY_STOP', 'DAY_STOP'])
      expect(without(caseOf('CEIL 06'), ['XAUUSD']).symbols).toMatchObject([{ no_plan: 'BELOW_MIN' }, { state: 'UNKNOWN' }])
    })

    it('is asked nothing with both rules off', () => {
      expect(without(caseOf('CEIL 01'), ['XAUUSD'], { day_stop_losses: null, week_kill_r_hundredths: null }).symbols.map((one) => one.state)).toEqual(['SIZED', 'SIZED'])
    })
  })

  it('does not know without the history R8 is read from', () => {
    const input = ceilingInputOf(caseOf('CEIL 01'), DAY)
    expect(ceilingsOf({ ...input, drawdown: null }).symbols.map((one) => one.unknown)).toEqual(['NO_READ', 'NO_READ'])
  })

  it('leaves last week’s trades out of the week, and yesterday’s out of the day', () => {
    const lastWeek = day({ ...loss('XAUUSD', '09:00:00', -90_000), daysBefore: 6 }, { ...loss('US500', '09:00:00', -1_000), daysBefore: 1 })
    expect(judge(lastWeek)).toMatchObject({ day_losses: [], symbols: [{ state: 'SIZED', week_r_hundredths: null }, { state: 'SIZED', week_r_hundredths: -10 }] })
  })

  it('names the day’s losses and when it ended, on the broker’s clock', () => {
    expect(judge(caseOf('CEIL 07b'))).toMatchObject({
      day_stop_at: '2026-12-26T10:30:00',
      day_losses: [
        { symbol: 'XAUUSD', direction: 'SHORT', closed_broker: '2026-12-26T09:00:00', net_minor: -4_000, trades: 2 },
        { symbol: 'XAUUSD', direction: 'SHORT', closed_broker: '2026-12-26T10:30:00', net_minor: -2_000, trades: 1 },
      ],
    })
  })
})
