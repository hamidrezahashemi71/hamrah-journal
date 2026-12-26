import { describe, expect, it } from 'vitest'

import { actionsOf, windowOf, type ActionFacts, type ActionPlan, type ActionSignal, type ActionTrade } from './actions.ts'

/** What he did with each signal (SIG-HIST-1 item 2, D-1074), on records built by hand. Broker seconds from a round minute. */
const T = 1_763_640_000 // a whole minute, broker clock
const signal = (id: string, minute: number, side: 'LONG' | 'SHORT' = 'LONG'): ActionSignal => ({ id, symbol: 'XAUUSD', side, signal_time: T + minute * 60, broker_day: '2026-11-18' })
const trade = (id: string, entryMinute: number | null, extra: Partial<ActionTrade> = {}): ActionTrade =>
  ({ id, symbol: 'XAUUSD', side: 'LONG', entry_time: entryMinute === null ? null : T + entryMinute * 60, from_plan_card_id: null, ...extra })
const plan = (card_id: string, extra: Partial<ActionPlan> = {}): ActionPlan => ({ card_id, sent: false, filled: false, ...extra })
const facts = (over: Partial<ActionFacts> = {}): ActionFacts => ({ plans: new Map(), reconciled: new Map(), trades: [], knownThrough: () => T + 3_600, ...over })
const actions = (signals: readonly ActionSignal[], over: Partial<ActionFacts> = {}) =>
  Object.fromEntries([...actionsOf(signals, facts(over))].map(([id, did]) => [id, [did.action, did.trade_card_id]]))

describe('the window is the reconciliation\'s: the key bar\'s close to the sixth minute\'s close', () => {
  it('[signal + 2 min, signal + 8 min)', () => {
    expect(windowOf({ signal_time: T })).toEqual({ window_from: T + 120, window_to: T + 480 })
  })

  it.each([
    ['at the key bar\'s close', 2, 'TAKEN'],
    ['in the last second of the sixth minute', 7.99, 'TAKEN'],
    ['at the sixth minute\'s close — outside', 8, 'LET_PASS'],
    ['in the key bar', 1.5, 'LET_PASS'],
  ])('a trade %s', (_, minute, action) => {
    expect(actions([signal('s', 0)], { trades: [{ ...trade('t', 0), entry_time: T + Math.round(minute * 60) }] }).s?.[0]).toBe(action)
  })

  it('only his trade of the signal\'s symbol and side', () => {
    expect(actions([signal('s', 0)], { trades: [trade('t1', 3, { side: 'SHORT' }), trade('t2', 3, { symbol: 'US30' })] })).toEqual({ s: ['LET_PASS', null] })
  })
})

describe('the order of the records', () => {
  it('a trade recorded from the signal\'s plan, at any minute — the plan link beats the window', () => {
    expect(actions([signal('s', 0)], { plans: new Map([['s', plan('p', { sent: true })]]), trades: [trade('t', 95, { from_plan_card_id: 'p' })] })).toEqual({ s: ['TAKEN', 't'] })
  })

  it('a filled executor order with no trade recorded yet is taken, its trade not yet known', () => {
    expect(actions([signal('s', 0)], { plans: new Map([['s', plan('p', { sent: true, filled: true })]]) })).toEqual({ s: ['TAKEN', null] })
  })

  it('a stored reconciliation names the trade before the window rule is asked', () => {
    expect(actions([signal('s', 0)], { reconciled: new Map([['s', 't9']]), trades: [trade('t1', 3), trade('t9', 30)] })).toEqual({ s: ['TAKEN', 't9'] })
  })

  it('a reconciled trade no longer among his live trades (in the bin, destroyed) names nothing: the window decides', () => {
    expect(actions([signal('s', 0)], { reconciled: new Map([['s', 't9']]), trades: [trade('t1', 3)] })).toEqual({ s: ['TAKEN', 't1'] })
    expect(actions([signal('s', 0)], { reconciled: new Map([['s', 't9']]) })).toEqual({ s: ['LET_PASS', null] })
  })

  it.each([
    ['sent (an order, his hold, or the sync\'s ticket) and nothing filled', true, 'SENT_UNFILLED'],
    ['made and never sent', false, 'PLAN_MADE'],
  ])('a plan %s', (_, sent, action) => {
    expect(actions([signal('s', 0)], { plans: new Map([['s', plan('p', { sent })]]) })).toEqual({ s: [action, null] })
  })

  it('a plan sent, and a trade of his inside the window anyway: taken', () => {
    expect(actions([signal('s', 0)], { plans: new Map([['s', plan('p', { sent: true })]]), trades: [trade('t', 4)] })).toEqual({ s: ['TAKEN', 't'] })
  })
})

describe('two signals, one trade', () => {
  it('the earlier signal keeps it; the later one reads by its own records', () => {
    expect(actions([signal('late', 2), signal('early', 0)], { trades: [trade('t', 4)] })).toEqual({ early: ['TAKEN', 't'], late: ['LET_PASS', null] })
  })

  it('a trade from the LATER signal\'s plan is not the earlier one\'s, though it filled inside its window', () => {
    const plans = new Map([['late', plan('p', { sent: true })]])
    expect(actions([signal('early', 0), signal('late', 3)], { plans, trades: [trade('t', 5, { from_plan_card_id: 'p' })] })).toEqual({ early: ['LET_PASS', null], late: ['TAKEN', 't'] })
  })

  /** PLAN-PARTS-2 (D-1244). Red-proof, this file alone: only the first of the plan's trades claimed. */
  it('both trades of a two-target plan are its signal’s: the second half is not given to another signal’s window', () => {
    const plans = new Map([['s', plan('p', { sent: true })]])
    const halves = [trade('h1', 4, { from_plan_card_id: 'p' }), trade('h2', 5, { from_plan_card_id: 'p' })]
    expect(actions([signal('s', 0), signal('next', 2)], { plans, trades: halves })).toEqual({ s: ['TAKEN', 'h1'], next: ['LET_PASS', null] })
  })

  it('a reconciled trade is not matched again by a window', () => {
    expect(actions([signal('a', 0), signal('b', 2)], { reconciled: new Map([['a', 't']]), trades: [trade('t', 4)] })).toEqual({ a: ['TAKEN', 't'], b: ['LET_PASS', null] })
  })

  it('a trade MetaTrader never held is matched by nothing but its plan', () => {
    expect(actions([signal('s', 0)], { trades: [trade('typed', null)] })).toEqual({ s: ['LET_PASS', null] })
  })
})

describe('let pass only once his MetaTrader is known recorded past the window', () => {
  it.each([
    ['recorded through the window\'s end', T + 480, 'LET_PASS'],
    ['recorded only to a second before it', T + 479, 'UNKNOWN'],
    ['nothing known that day', null, 'UNKNOWN'],
  ])('%s', (_, through, action) => {
    expect(actions([signal('s', 0)], { knownThrough: () => through }).s?.[0]).toBe(action)
  })
})
