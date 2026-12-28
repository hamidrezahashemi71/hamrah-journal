import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import type { GuardFacts } from '../live-guard/facts.ts'
import { deal, facts, NOON } from '../live-guard/test-facts.ts'
import type { TerminalOrder } from '../schemas/terminal.ts'
import { planGates } from './plan-gates.ts'
import { NO_STAND_INS } from './one-order-gate.ts'
import { NO_ORDERS } from './plan-orders.ts'
import { sendGates, type GateId, type SendFacts, type SendPlan } from './send-gates.ts'

/**
 * **A plan with two targets, at the send gates** (PLAN-PARTS-2, D-1237), on `send-gates.test.ts`'s account and plan: long
 * 0.10 lot XAUUSD, 4150.00, stop 4140.00, first target 4160.00 (1R), second 4180.00 (3R), 0.05 each.
 */
const PLAN: SendPlan = {
  id: 'plan-1', day: '2026-10-12', open: true, symbol: 'XAUUSD', direction: 'LONG',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, volume_lots_hundredths: 10,
  target2_price_scaled: 418_000, part1_lots_hundredths: 5,
  scenario_group_id: null, setup_rr_min_hundredths: null, own_orders: NO_ORDERS, stand_ins: NO_STAND_INS, awaiting_trigger: false,
}
const NOTHING_WAITING: SendFacts['pendings'] = { read: { state: 'read', login: 96_440, orders: [], positions: [] }, unanswered: [], own_tickets: [] }
const OPENING = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })

function input(plan: Partial<SendPlan> = {}, over: Partial<SendFacts> = {}, guard: GuardFacts = facts()): SendFacts {
  return {
    plan: { ...PLAN, ...plan }, today: '2026-10-12', judged: { facts: guard, evaluation: evaluate(guard, []), deals: [OPENING] },
    accountRrMinHundredths: 100, dayEnded: false, paused: null, live: [],
    heartbeat: { beat: { login: 96_440, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.00' }, age_ms: 4_000 },
    login: 96_440, switchOn: true, tokenSet: true, pendings: NOTHING_WAITING, ...over,
  }
}
const row = (given: SendFacts, id: GateId) => sendGates(given).rows.find((one) => one.gate === id)
/** The first half, placed and waiting in MetaTrader. */
const ORDER_WAITING: TerminalOrder = {
  ticket: 'ORDER:7', pending_type: 'BUY_LIMIT', trigger_scaled: null, symbol: 'XAUUSD', direction: 'LONG',
  volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: 416_000,
}
/** The fixture's gold with another lot grid. */
function onGrid(min_lot: number, lot_step: number): GuardFacts {
  const guard = facts()
  const gold = guard.instruments.get('XAUUSD')
  if (gold === undefined) throw new Error('no gold in the fixture')
  return { ...guard, instruments: new Map([...guard.instruments, ['XAUUSD', { ...gold, min_lot, lot_step }]]) }
}

describe('S1 — the second target and each half', () => {
  it('passes a pair whose halves are each an order of their own', () => {
    expect(row(input(), 'S1')).toMatchObject({ pass: true, reason: { key: 'complete' } })
  })
  it('refuses a second target at the first, short of it, or on the wrong side — LONG and SHORT', () => {
    for (const second of [416_000, 415_500, 413_000]) expect(row(input({ target2_price_scaled: second }), 'S1'), String(second)).toMatchObject({ pass: false, reason: { key: 'target2-side' } })
    const short = { direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 414_000 } as const
    expect(row(input({ ...short, target2_price_scaled: 414_500 }), 'S1')?.reason.key).toBe('target2-side')
    expect(row(input({ ...short, target2_price_scaled: 412_000 }), 'S1')?.reason.key).toBe('complete')
  })
  it('refuses either half below the minimum lot, and names it', () => {
    expect(row(input({}, {}, onGrid(6, 1)), 'S1')?.reason).toEqual({ key: 'half-below-min', half: 1, lots_hundredths: 5, min_lot: 6 })
    expect(row(input({ part1_lots_hundredths: 8 }, {}, onGrid(3, 1)), 'S1')?.reason).toEqual({ key: 'half-below-min', half: 2, lots_hundredths: 2, min_lot: 3 })
  })
  it('refuses either half off the lot step, and names it', () => {
    expect(row(input({ part1_lots_hundredths: 5 }, {}, onGrid(2, 2)), 'S1')?.reason).toEqual({ key: 'half-off-step', half: 1, lots_hundredths: 5, lot_step: 2 })
    expect(row(input({ volume_lots_hundredths: 11, part1_lots_hundredths: 6 }, {}, onGrid(2, 2)), 'S1')?.reason).toEqual({ key: 'half-off-step', half: 2, lots_hundredths: 5, lot_step: 2 })
  })
  it('counts the step from zero, as the EA does — where the minimum lot is not a whole number of steps', () => {
    // The EA floors 0.11 to 0.10 and says nothing: MetaTrader would hold less than the ledger's risk (data-integrity-reviewer).
    expect(row(input({ volume_lots_hundredths: 22, part1_lots_hundredths: 11 }, {}, onGrid(1, 10)), 'S1')?.reason).toEqual({ key: 'half-off-step', half: 1, lots_hundredths: 11, lot_step: 10 })
    expect(row(input({ volume_lots_hundredths: 30, part1_lots_hundredths: 20 }, {}, onGrid(1, 10)), 'S1')?.reason.key, 'the form’s own split').toBe('complete')
  })
  it('refuses a half with no lots: none written, or the first half the whole total', () => {
    expect(row(input({ part1_lots_hundredths: null }), 'S1')?.reason).toEqual({ key: 'half-empty', half: 1 })
    expect(row(input({ part1_lots_hundredths: 10 }), 'S1')?.reason).toEqual({ key: 'half-empty', half: 2 })
  })
  it('a lot grid nobody read is ✖ at the send, and is not asked about while the plan is written', () => {
    expect(row(input({}, { judged: null }), 'S1')).toMatchObject({ pass: false, reason: { key: 'no-facts' } })
    expect(planGates(input({}, { judged: null })).rows[0]).toMatchObject({ pass: true, reason: { key: 'complete' } })
    expect(planGates(input({}, {}, onGrid(6, 1))).rows[0]?.reason.key, 'the form says a half too small as it is written').toBe('half-below-min')
  })
})

describe('S2 — each half on its own target', () => {
  it('a 1R half under a 1.5 minimum refuses the plan, though the average is 2.00', () => {
    const verdict = sendGates(input({}, { accountRrMinHundredths: 150 }))
    expect(verdict.rows[1]).toEqual({ gate: 'S2', pass: false, reason: { key: 'rr-parts-below', first_hundredths: 100, second_hundredths: 300, average_hundredths: 200, min_hundredths: 150, source: 'account' } })
    expect(verdict.sendable).toBe(false)
  })
  it('the play’s own minimum comes first, as for one target', () => {
    expect(row(input({ setup_rr_min_hundredths: 200 }), 'S2')?.reason).toMatchObject({ key: 'rr-parts-below', min_hundredths: 200, source: 'setup' })
  })
  it('passes when both halves do, and says the average, weighted by lots', () => {
    expect(row(input({ part1_lots_hundredths: 7 }), 'S2')).toEqual({ gate: 'S2', pass: true, reason: { key: 'rr-parts-ok', first_hundredths: 100, second_hundredths: 300, average_hundredths: 160, min_hundredths: 100, source: 'account' } })
  })
  it('with no minimum set it passes and says the three figures; a half with no lots has no average', () => {
    expect(row(input({}, { accountRrMinHundredths: null }), 'S2')?.reason).toEqual({ key: 'rr-parts-unset', first_hundredths: 100, second_hundredths: 300, average_hundredths: 200 })
    expect(row(input({ part1_lots_hundredths: null }), 'S2')?.reason).toMatchObject({ average_hundredths: null })
  })
})

describe('the rest judge the plan’s total, once', () => {
  const one = { target2_price_scaled: null, part1_lots_hundredths: null }
  it('S3, S4, S5 and S10 say of a pair exactly what they say of one order of its total', () => {
    const pair = sendGates(input())
    const whole = sendGates(input(one))
    for (const id of ['S3', 'S4', 'S5', 'S10'] as const) expect(pair.rows.find((given) => given.gate === id), id).toEqual(whole.rows.find((given) => given.gate === id))
    expect(pair.risk_minor).toBe(whole.risk_minor)
  })
  it('S3 refuses a pair whose halves would each pass alone', () => {
    // 0.05 is 52.00 with its commissions, within the 100.00 cap; the two are 104.00.
    expect(row(input({ ...one, volume_lots_hundredths: 5 }), 'S3')?.pass).toBe(true)
    expect(row(input(), 'S3')).toMatchObject({ pass: false, reason: { key: 'risk-above', risk_minor: 10_400, cap_minor: 10_000 } })
  })
  it('S10 never refuses the plan’s own half waiting in MetaTrader, and refuses another plan’s', () => {
    const waiting = (own_tickets: readonly string[]): SendFacts['pendings'] => ({
      read: { state: 'read', login: 96_440, positions: [], orders: [ORDER_WAITING] }, unanswered: [], own_tickets })
    expect(row(input({}, { pendings: waiting(['ORDER:7']) }), 'S10')?.pass).toBe(true)
    expect(row(input({}, { pendings: waiting([]) }), 'S10')?.reason).toMatchObject({ key: 'order-live', ticket: 'ORDER:7' })
  })
})
