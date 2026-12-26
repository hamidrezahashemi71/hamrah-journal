import { describe, expect, it } from 'vitest'

import { makeCard, makeResultCard, makeTradeCard } from '../../server/test-support/fixtures.ts'
import type { Card } from '../schemas/card.ts'
import { brokerSessionAt, minutesToNyOpen } from '../sessions/broker-session.ts'
import type { MoodRow } from './broker-wall.ts'
import { tradeStamps, type StampInput } from './stamps.ts'

/**
 * GREEN-1's stamps (D-653…D-656). Both brokers run at UTC+3 in these fixtures: broker 15:21 is 12:21Z, and his 15:51.
 */
const ACCOUNT = 'account-a'
const OFFSET = 180
const instantOf = (broker: string): string => new Date(Date.parse(`${broker}Z`) - OFFSET * 60_000).toISOString()

const trade = (id: string, broker: string, overrides: Partial<Card> = {}): Card =>
  makeTradeCard(ACCOUNT, { id, day: broker.slice(0, 10), mt5_broker_time: broker, occurred_at: instantOf(broker), ...overrides })
const result = (id: string, settles: string, broker: string, net: number, overrides: Partial<Card> = {}): Card =>
  makeResultCard(ACCOUNT, {
    id, settles_card_id: settles, mt5_broker_time: broker, occurred_at: instantOf(broker),
    profit_minor: Math.max(net, 0), loss_minor: Math.max(-net, 0), ...overrides,
  })
const plan = (id: string, broker: string): Card => makeCard(ACCOUNT, { id, kind: 'PLAN', occurred_at: instantOf(broker) })
const mood = (broker: string, value: MoodRow['mood'], overrides: Partial<MoodRow> = {}): MoodRow =>
  ({ account_id: ACCOUNT, broker_day: broker.slice(0, 10), at: instantOf(broker), mood: value, ...overrides })

const input = (over: Partial<StampInput>): StampInput => ({ trades: [], settling: [], plans: [], moods: [], offsets: [], ...over })
const stampOf = (over: Partial<StampInput>, id: string) => {
  const found = tradeStamps(input(over)).get(id)
  if (found === undefined) throw new Error(`no stamps for ${id}`)
  return found
}

describe('plan age (G1)', () => {
  it('is the minutes from the plan to the fill', () => {
    const t = trade('t1', '2026-10-12T20:51:00', { from_plan_card_id: 'p1' })
    expect(stampOf({ trades: [t], plans: [plan('p1', '2026-10-12T20:47:00')] }, 't1')).toMatchObject({ has_plan: true, plan_age_min: 4 })
  })

  it('rounds to the nearest minute — the 2026-10-12 trade, 3 m 45 s after its plan, reads 4', () => {
    const t = trade('t1', '2026-10-12T20:51:32', { from_plan_card_id: 'p1' })
    expect(stampOf({ trades: [t], plans: [plan('p1', '2026-10-12T20:47:47')] }, 't1').plan_age_min).toBe(4)
  })

  it('is absent, never 0, without a plan', () => {
    expect(stampOf({ trades: [trade('t1', '2026-10-20T15:27:00')] }, 't1')).toMatchObject({ has_plan: false, plan_age_min: null })
  })

  it('a later leg reads the half that opened the pyramid, filled in one second and listed second (D-1241)', () => {
    const at = '2026-10-12T20:51:00'
    const other = trade('t0', at, { from_plan_card_id: 'p2', mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 1 })
    const opener = trade('t1', at, { from_plan_card_id: 'p1', mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 })
    const add = trade('t3', '2026-10-12T21:00:00', { mt5_ticket: 'DEAL:3', pyramid_id: 'DEAL:1', leg_index: 2 })
    const both = { trades: [other, opener, add], plans: [plan('p1', '2026-10-12T20:41:00'), plan('p2', '2026-10-12T20:01:00')] }
    expect(stampOf(both, 't3')).toEqual(stampOf({ ...both, trades: [opener, other, add] }, 't3'))
  })

  it('a later leg with no plan of its own takes leg 1’s plan age; one with its own keeps it', () => {
    const leg1 = trade('t1', '2026-10-12T20:51:00', { from_plan_card_id: 'p1', mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 })
    const leg2 = trade('t2', '2026-10-12T21:10:00', { mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2 })
    const leg3 = trade('t3', '2026-10-12T21:20:00', { mt5_ticket: 'DEAL:3', pyramid_id: 'DEAL:1', leg_index: 3, from_plan_card_id: 'p2' })
    const all = tradeStamps(input({ trades: [leg1, leg2, leg3], plans: [plan('p1', '2026-10-12T20:47:00'), plan('p2', '2026-10-12T21:18:00')] }))
    expect(all.get('t2')).toMatchObject({ has_plan: true, plan_age_min: 4 })
    expect(all.get('t3')).toMatchObject({ has_plan: true, plan_age_min: 2 })
  })
})

describe('minutes since the last loss (G1)', () => {
  const earlier = trade('t1', '2026-10-20T15:00:00')

  it('counts from the latest losing result closed before the fill', () => {
    const settling = [
      result('r0', 't1', '2026-10-20T15:05:00', -2000), result('r1', 't1', '2026-10-20T15:16:00', -515),
      result('later', 't1', '2026-10-20T15:30:00', -100),
    ]
    expect(stampOf({ trades: [earlier, trade('t2', '2026-10-20T15:21:00')], settling }, 't2').since_last_loss_min).toBe(5)
  })

  it('the 2026-10-20 second trade, 5 m 20 s after the loss, reads 5', () => {
    const settling = [result('r1', 't1', '2026-10-20T15:23:42', -118_087)]
    expect(stampOf({ trades: [earlier, trade('t2', '2026-10-20T15:29:02')], settling }, 't2').since_last_loss_min).toBe(5)
  })

  it('ignores wins, other accounts, other broker days, and a loss closed after the fill', () => {
    const settling = [
      result('win', 't1', '2026-10-20T15:18:00', 900),
      result('other', 't1', '2026-10-20T15:19:00', -100, { account_id: 'account-b' }),
      result('yesterday', 't1', '2026-10-19T23:50:00', -100),
      result('after', 't1', '2026-10-20T15:30:00', -100),
    ]
    expect(stampOf({ trades: [earlier, trade('t2', '2026-10-20T15:21:00')], settling }, 't2').since_last_loss_min).toBeNull()
  })

  it('places a hand-typed result by the stored offset — not by assuming one', () => {
    const typed = result('r1', 't1', '2026-10-20T15:16:00', -515, { mt5_broker_time: null })
    const over = { trades: [earlier, trade('t2', '2026-10-20T15:21:00')], settling: [typed] }
    expect(stampOf({ ...over, offsets: [{ broker_day: '2026-10-01', offset_minutes: OFFSET }] }, 't2').since_last_loss_min).toBe(5)
    expect(stampOf(over, 't2').since_last_loss_min).toBeNull()
  })
})

describe('trade number and streak (G10)', () => {
  it('numbers positions, not legs, and lists how the closed ones before it ended', () => {
    const a = trade('a', '2026-10-20T10:00:00')
    const b = trade('b', '2026-10-20T11:00:00', { mt5_ticket: 'DEAL:7', pyramid_id: 'DEAL:7', leg_index: 1 })
    const bLeg2 = trade('b2', '2026-10-20T11:30:00', { mt5_ticket: 'DEAL:8', pyramid_id: 'DEAL:7', leg_index: 2 })
    const c = trade('c', '2026-10-20T15:21:00')
    const settling = [
      result('ra', 'a', '2026-10-20T10:30:00', -300),
      result('rb', 'b', '2026-10-20T12:00:00', 500), result('rb2', 'b2', '2026-10-20T12:00:00', -900),
    ]
    const all = tradeStamps(input({ trades: [c, bLeg2, a, b], settling }))
    expect(all.get('a')).toMatchObject({ trade_no: 1, streak_before: [] })
    expect(all.get('b')).toMatchObject({ trade_no: 2, streak_before: ['L'] })
    expect(all.get('b2')).toMatchObject({ trade_no: 2, streak_before: ['L'] })
    expect(all.get('c')).toMatchObject({ trade_no: 3, streak_before: ['L', 'L'] })
  })

  it('leaves out a position still open, or closed after the fill', () => {
    const settling = [result('ra', 'a', '2026-10-20T15:40:00', 300)]
    const all = tradeStamps(input({ trades: [trade('a', '2026-10-20T15:00:00'), trade('c', '2026-10-20T15:21:00'), trade('d', '2026-10-20T15:50:00')], settling }))
    expect(all.get('c')).toMatchObject({ trade_no: 2, streak_before: [] })
    expect(all.get('d')).toMatchObject({ trade_no: 3, streak_before: ['W'] })
  })

  it('a leg filed after broker midnight keeps leg 1’s number and streak; its own session and loss gap are its own', () => {
    const before = trade('before', '2026-10-19T20:00:00')
    const leg1 = trade('l1', '2026-10-19T23:50:00', { mt5_ticket: 'DEAL:5', pyramid_id: 'DEAL:5', leg_index: 1 })
    const leg2 = trade('l2', '2026-10-20T03:10:00', { mt5_ticket: 'DEAL:6', pyramid_id: 'DEAL:5', leg_index: 2 })
    const settling = [result('rb', 'before', '2026-10-19T21:00:00', -400)]
    const all = tradeStamps(input({ trades: [leg2, leg1, before], settling }))
    expect(all.get('l1')).toMatchObject({ trade_no: 2, streak_before: ['L'], session: 'new_york' })
    expect(all.get('l2')).toMatchObject({ trade_no: 2, streak_before: ['L'], session: 'asia', since_last_loss_min: null })
  })

  it('starts again at broker midnight, though his clock reads the same day (broker 23:40 → his 00:10 next day)', () => {
    const late = trade('late', '2026-10-19T23:40:00', { day: '2026-10-20' })
    const morning = trade('morning', '2026-10-20T10:00:00', { day: '2026-10-20' })
    const all = tradeStamps(input({ trades: [morning, late], settling: [result('r', 'late', '2026-10-19T23:55:00', -100)] }))
    expect(all.get('late')?.trade_no).toBe(1)
    expect(all.get('morning')).toMatchObject({ trade_no: 1, streak_before: [], since_last_loss_min: null })
  })
})

describe('session and the NY countdown (G7)', () => {
  it.each([
    [2 * 60 + 59, null], [3 * 60, 'asia'], [9 * 60 + 59, 'asia'], [10 * 60, 'london'], [16 * 60 + 29, 'london'],
    [16 * 60 + 30, 'overlap'], [18 * 60 + 59, 'overlap'], [19 * 60, 'new_york'], [23 * 60 + 59, 'new_york'],
  ])('minute %i of the broker day is %s', (minute, session) => {
    expect(brokerSessionAt(minute)).toBe(session)
  })

  it.each([[16 * 60 + 30, null], [15 * 60, 90], [14 * 60 + 59, null], [16 * 60 + 29, 1]])('minute %i is %s before the open', (minute, left) => {
    expect(minutesToNyOpen(minute)).toBe(left)
  })

  it('reads the broker’s wall clock to the minute', () => {
    expect(stampOf({ trades: [trade('t', '2026-10-20T15:21:40')] }, 't')).toMatchObject({ session: 'london', minutes_to_ny_open: 69 })
  })

  it.each([
    ['09:59:59', 'asia', null], ['10:00:00', 'london', null], ['16:29:00', 'london', 1], ['16:30:00', 'overlap', null],
    ['18:59:59', 'overlap', null], ['19:00:00', 'new_york', null], ['15:00:00', 'london', 90], ['14:59:00', 'london', null],
  ])('a fill at broker %s is %s, %s minutes before the open', (clock, session, left) => {
    expect(stampOf({ trades: [trade('t', `2026-10-20T${clock}`)] }, 't')).toMatchObject({ session, minutes_to_ny_open: left })
  })

  it('is absent when the broker clock cannot be known', () => {
    const typed = trade('t', '2026-10-20T15:21:00', { mt5_broker_time: null })
    expect(stampOf({ trades: [typed] }, 't')).toMatchObject({ session: null, minutes_to_ny_open: null, trade_no: null })
    expect(stampOf({ trades: [typed], offsets: [{ broker_day: '2026-10-01', offset_minutes: OFFSET }] }, 't')).toMatchObject({ session: 'london', trade_no: 1 })
  })
})

describe('mood at entry (G2)', () => {
  it('is the latest mood set at or before the fill, never a later one', () => {
    const moods = [mood('2026-10-20T09:00:00', 'CALM'), mood('2026-10-20T15:21:00', 'GREEDY'), mood('2026-10-20T15:22:00', 'ANGRY')]
    expect(stampOf({ trades: [trade('t', '2026-10-20T15:21:00')], moods }, 't').entry_mood).toBe('GREEDY')
  })

  it('reads the mood of the tab the trade is filed on — a fill at his 00:10 is the broker’s day before', () => {
    // Broker 23:40 is his 00:10 on 10-20; the mood he set at his 00:05 is kept under that tab, 10-20 (0038).
    const late = trade('t', '2026-10-19T23:40:00', { day: '2026-10-20' })
    const moods = [mood('2026-10-19T23:35:00', 'ANGRY', { broker_day: '2026-10-20' }), mood('2026-10-19T22:00:00', 'CALM')]
    expect(stampOf({ trades: [late], moods }, 't').entry_mood).toBe('ANGRY')
  })

  it('knows the mood of a hand-typed trade, which has no broker clock', () => {
    const typed = trade('t', '2026-10-20T15:21:00', { mt5_broker_time: null })
    expect(stampOf({ trades: [typed], moods: [mood('2026-10-20T09:00:00', 'TIRED')] }, 't').entry_mood).toBe('TIRED')
  })

  it('reads only the account’s own day', () => {
    const moods = [mood('2026-10-19T22:00:00', 'ANGRY'), mood('2026-10-20T09:00:00', 'CALM', { account_id: 'account-b' })]
    expect(stampOf({ trades: [trade('t', '2026-10-20T15:21:00')], moods }, 't').entry_mood).toBeNull()
  })
})

describe('a day with none of these', () => {
  it('stamps a lone hand-typed trade with nothing but «no plan»', () => {
    expect(stampOf({ trades: [trade('t', '2026-10-20T01:00:00', { mt5_broker_time: null })] }, 't')).toEqual({
      has_plan: false, plan_age_min: null, since_last_loss_min: null, trade_no: null, streak_before: [],
      session: null, minutes_to_ny_open: null, entry_mood: null, entry_source: null, alive_tomorrow: null, setup_outside: false,
    })
  })
})

describe('where the entry came from (EXEC-1 item 8, D-710)', () => {
  const POSITION = 'POSITION:385816903'
  it('PLAN_EXECUTOR when its position is one the executor’s fill opened; MANUAL when the ledger holds no such one', () => {
    const fromPlan = trade('a', '2026-10-20T10:00:00', { mt5_position_ticket: POSITION })
    const byHand = trade('b', '2026-10-20T11:00:00', { mt5_position_ticket: 'POSITION:385816999' })
    const read = input({ trades: [fromPlan, byHand], executorPositions: new Set([POSITION]) })
    expect(tradeStamps(read).get('a')?.entry_source).toBe('PLAN_EXECUTOR')
    expect(tradeStamps(read).get('b')?.entry_source).toBe('MANUAL')
  })

  it('null — never MANUAL — when the ledger was not read, or the trade holds no position', () => {
    const fromPlan = trade('a', '2026-10-20T10:00:00', { mt5_position_ticket: POSITION })
    expect(tradeStamps(input({ trades: [fromPlan] })).get('a')?.entry_source).toBeNull()
    expect(tradeStamps(input({ trades: [fromPlan], executorPositions: null })).get('a')?.entry_source).toBeNull()
    const typed = trade('t', '2026-10-20T10:00:00', { mt5_position_ticket: null })
    expect(tradeStamps(input({ trades: [typed], executorPositions: new Set([POSITION]) })).get('t')?.entry_source).toBeNull()
  })
})

/**
 * SURVIVE-1 (D-779, D-781). Red-proofs, each against this file alone: a leg with no row read as «بله»; a later leg judged
 * by its own empty setup instead of leg 1's; the list compared by setup id — each turned a case below red.
 */
describe('«فردا» as the guard froze it, and the setup lock', () => {
  const POSITION = 'POSITION:385816903'
  it('takes each leg’s frozen state by its position; none for a leg with no row or no position', () => {
    const seen = trade('a', '2026-10-27T10:00:00', { mt5_position_ticket: POSITION })
    const unseen = trade('b', '2026-10-27T11:00:00', { mt5_position_ticket: 'POSITION:385816999' })
    const typed = trade('c', '2026-10-27T12:00:00', { mt5_position_ticket: null })
    const read = tradeStamps(input({ trades: [seen, unseen, typed], survive: new Map([[POSITION, 'at_risk'], ['POSITION:385816999', null]]) }))
    expect([read.get('a'), read.get('b'), read.get('c')].map((stamps) => stamps?.alive_tomorrow)).toEqual(['at_risk', null, null])
    expect(tradeStamps(input({ trades: [seen] })).get('a')?.alive_tomorrow).toBeNull()
  })

  it('marks a setup off the account’s list — by name, every version — and a later leg by leg 1’s', () => {
    const names = new Map<string, string | null>([['SP2L@1.0', 'SP2L'], ['sp2l-1-1', 'SP2L'], ['brk', 'BRK'], ['NONE', null]])
    const lock = { allowed: ['SP2L'], names }
    const leg1 = trade('l1', '2026-10-27T10:00:00', { setup_id: 'brk', mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 })
    const leg2 = trade('l2', '2026-10-27T10:30:00', { setup_id: null, mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2 })
    const newer = trade('n', '2026-10-27T11:00:00', { setup_id: 'sp2l-1-1' })
    const none = trade('x', '2026-10-27T12:00:00', { setup_id: 'NONE' })
    const untagged = trade('u', '2026-10-27T13:00:00', { setup_id: null })
    const read = tradeStamps(input({ trades: [leg1, leg2, newer, none, untagged], setupLock: lock }))
    // «Main» (NONE) is never outside — the built-in play, his main path (HOUG-1, D-1026).
    expect(['l1', 'l2', 'n', 'x', 'u'].map((id) => read.get(id)?.setup_outside)).toEqual([true, true, false, false, false])
    expect(tradeStamps(input({ trades: [leg1] })).get('l1')?.setup_outside).toBe(false)
  })
})
