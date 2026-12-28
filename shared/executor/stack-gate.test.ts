import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import type { GuardFacts } from '../live-guard/facts.ts'
import { deal, facts, NOON, position } from '../live-guard/test-facts.ts'
import type { TerminalOrder, TerminalPosition } from '../schemas/terminal.ts'
import { NO_STAND_INS } from './one-order-gate.ts'
import { NO_ORDERS } from './plan-orders.ts'
import { sendGates, type SendFacts, type SendPlan } from './send-gates.ts'
import type { PendingFacts } from './waiting.ts'

/**
 * **S10 — one leg at a time on a symbol and side, until break-even** (RISK-FRAME-1 session 2, D-1209; the plan's §1.5): R10's
 * condition as a gate, over `sendGates`. Gold, long; the guard's fixture day. 2026-12-15: P-9679A's long XAUUSD while
 * 415203304 was long with its stop below its entry → ✖. 2026-12-16: P-8ZA6F's long US500 while P-N7JE2's buy limit waited → ✖.
 *
 * Red-proofs, each against this file alone: a second leg passed before break-even; a send passed beside a live same-side
 * order; the other side or another symbol refused.
 */
const LOGIN = 96_440
const PLAN: SendPlan = {
  id: 'plan-9679a', day: '2026-10-12', open: true, symbol: 'XAUUSD', direction: 'LONG',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5,
  scenario_group_id: null, setup_rr_min_hundredths: null, own_orders: NO_ORDERS, stand_ins: NO_STAND_INS, awaiting_trigger: false, target2_price_scaled: null, part1_lots_hundredths: null,
}
const OPENING = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
const ORDER: TerminalOrder = {
  ticket: 'ORDER:600000001', pending_type: 'BUY_LIMIT', trigger_scaled: null, symbol: 'XAUUSD', direction: 'LONG',
  volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 414_500, stop_scaled: 413_500, target_scaled: 416_500,
}
/** 415203304: long gold, its stop 3.24 below its entry — not at break-even. */
const LEG = position({ ticket: 'POSITION:415203304', entry_scaled: 370_299, stop_scaled: 369_975 })

const read = (orders: readonly TerminalOrder[] = [], more: Partial<PendingFacts> = {}, positions: readonly TerminalPosition[] = []): PendingFacts => ({
  read: { state: 'read', login: LOGIN, orders, positions }, unanswered: [], own_tickets: [], ...more,
})
function input(guard: GuardFacts | null, pendings: PendingFacts, plan: SendPlan = PLAN): SendFacts {
  return {
    plan, today: '2026-10-12', judged: guard === null ? null : { facts: guard, evaluation: evaluate(guard, []), deals: [OPENING] }, accountRrMinHundredths: null,
    dayEnded: false, paused: null, live: [], heartbeat: null, login: LOGIN, switchOn: true, tokenSet: true, pendings,
  }
}
const s10 = (facts_: SendFacts) => sendGates(facts_).rows.find((row) => row.gate === 'S10')

describe('S10 — one leg at a time until break-even', () => {
  it('nothing on the symbol and side: ✓, naming them — the tenth row', () => {
    const verdict = sendGates(input(facts(), read()))
    expect(verdict.rows.map((row) => row.gate)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10'])
    expect(s10(input(facts(), read()))).toEqual({ gate: 'S10', pass: true, reason: { key: 'stack-ok', side: 'LONG', symbol: 'XAUUSD' } })
  })

  it('2026-12-15: a long gold leg with its stop below its entry refuses the next long gold send, naming the leg', () => {
    expect(s10(input(facts({ positions: [LEG] }), read()))).toEqual({
      gate: 'S10', pass: false, reason: { key: 'leg-before-be', side: 'LONG', symbol: 'XAUUSD', ticket: 'POSITION:415203304' },
    })
    expect(s10(input(facts({ positions: [{ ...LEG, stop_scaled: null }] }), read()))?.reason.key).toBe('leg-before-be') // no stop: not at break-even
  })

  it('a stop moved back since the guard’s read: MetaTrader’s own position at the press refuses (data-integrity-reviewer)', () => {
    const atBe = { ...LEG, stop_scaled: 370_299 }
    const movedBack: TerminalPosition = { ticket: LEG.ticket, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 370_299, stop_scaled: 369_975, target_scaled: null }
    expect(s10(input(facts({ positions: [atBe] }), read([], {}, [movedBack])))?.reason).toEqual({ key: 'leg-before-be', side: 'LONG', symbol: 'XAUUSD', ticket: 'POSITION:415203304' })
    expect(s10(input(facts({ positions: [atBe] }), read([], {}, [{ ...movedBack, stop_scaled: 370_299 }])))?.pass).toBe(true)
  })

  it('the leg at break-even — its stop at its entry or beyond — lets the next leg go', () => {
    expect(s10(input(facts({ positions: [{ ...LEG, stop_scaled: 370_299 }] }), read()))?.pass).toBe(true)
    expect(s10(input(facts({ positions: [{ ...LEG, stop_scaled: 370_400 }] }), read()))?.pass).toBe(true)
  })

  it('2026-12-16: a live order of the symbol and side refuses — his by hand, or another plan’s sent and not yet answered', () => {
    expect(s10(input(facts(), read([ORDER])))).toEqual({ gate: 'S10', pass: false, reason: { key: 'order-live', side: 'LONG', symbol: 'XAUUSD', ticket: 'ORDER:600000001' } })
    const unanswered: PendingFacts['unanswered'] = [{ id: 'n7je2abc', symbol: 'XAUUSD', direction: 'LONG', risk_minor: 5_200 }]
    expect(s10(input(facts(), read([], { unanswered })))?.reason).toEqual({ key: 'order-live', side: 'LONG', symbol: 'XAUUSD', ticket: 'H#n7je2abc' })
  })

  it('the other side, or another symbol, is not refused — by a leg or by an order', () => {
    expect(s10(input(facts({ positions: [{ ...LEG, direction: 'SHORT', stop_scaled: 370_400 }] }), read()))?.pass).toBe(true) // a short, before its BE
    expect(s10(input(facts(), read([{ ...ORDER, direction: 'SHORT', pending_type: 'SELL_LIMIT', entry_scaled: 416_000, stop_scaled: 417_000, target_scaled: 414_000 }])))?.pass).toBe(true)
    expect(s10(input(facts({ positions: [{ ...LEG, symbol: 'US500', price_scale: 10 }] }), read()))?.pass).toBe(true)
    expect(s10(input(facts(), read([{ ...ORDER, symbol: 'US500', price_scale: 10 }])))?.pass).toBe(true)
    expect(s10(input(facts(), read([], { unanswered: [{ id: 'n7je2abc', symbol: 'XAUUSD', direction: 'SHORT', risk_minor: 5_200 }] })))?.pass).toBe(true)
  })

  it('this plan’s own order is S7’s to say, never S10’s', () => {
    expect(s10(input(facts(), read([ORDER], { own_tickets: ['ORDER:600000001'] })))?.pass).toBe(true)
  })

  it('absent is ✖, never ✓: no judging, not read, another login, a position opened since the guard’s read', () => {
    expect(s10(input(null, read()))?.reason).toEqual({ key: 'no-facts' })
    expect(s10(input(facts(), { read: { state: 'absent', reason: 'connector' }, unanswered: [], own_tickets: [] }))?.reason).toEqual({ key: 'pending-unread' })
    expect(s10(input(facts(), { ...read(), read: { state: 'read', login: 61_000_001, orders: [], positions: [] } }))?.reason).toEqual({ key: 'wrong-login', login: 61_000_001 })
    const opened: TerminalPosition = { ticket: 'POSITION:999000001', symbol: 'EURUSD', direction: 'SHORT', volume_lots_hundredths: 4, price_scale: 100_000, entry_scaled: 116_752, stop_scaled: 117_000, target_scaled: null }
    expect(s10(input(facts(), read([], {}, [opened])))).toEqual({ gate: 'S10', pass: false, reason: { key: 'positions-moved' } })
  })
})
