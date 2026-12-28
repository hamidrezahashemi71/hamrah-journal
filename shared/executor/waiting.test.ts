import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import type { GuardFacts } from '../live-guard/facts.ts'
import type { GuardInstrument } from '../live-guard/symbol-frame.ts'
import { deal, facts, GOLD, NOON, position } from '../live-guard/test-facts.ts'
import type { Deal } from '../schemas/deal.ts'
import type { TerminalOrder, TerminalPosition } from '../schemas/terminal.ts'
import { planGates, type PlanGateFacts } from './plan-gates.ts'
import { NO_STAND_INS } from './one-order-gate.ts'
import { NO_ORDERS } from './plan-orders.ts'
import { sendGates, type GateId, type SendFacts, type SendPlan } from './send-gates.ts'
import type { PendingFacts } from './waiting.ts'

/**
 * **S5 counts what MetaTrader holds waiting; S4 judges the symbol's own day** (RISK-FRAME-1 session 2, D-1209; the plan's §1.4,
 * §2.4, §2.5) — over `sendGates`, at the press, from his two days:
 *
 * - **2026-12-16**: US500 at 1.00 per point per lot (scale 10), 0.20 per lot per side; the day started at 9,748.23, the firm's
 *   open-risk limit 2 % → 194.96. P-N7JE2's buy limit 26.7 lots risks 109.47; P-8ZA6F's 25.5 lots, 109.65. Each alone ✓;
 *   the second with the first waiting: 109.47 + 109.65 = 219.12 > 194.96 → S5 ✖.
 * - **2026-12-15**: gold, the day started at 10,032.00, a 1.50 % XAUUSD day cap → 150.48. Position 415203304 long 0.25 lot,
 *   3.24 below its entry to its stop: 81.00 + 1.67 exit = 82.67, its opening commission 1.67 realized; P-9679A 0.25 lot
 *   4.00 to its stop: 100.00 + 3.34 = 103.34. Room 150.48 − 1.67 − 82.67 = 66.14 < 103.34 → S4 ✖ on the symbol.
 *
 * Red-proofs, each against this file alone: S5 ignoring the orders (12-16 passes); the first order alone refused; the read
 * not made reading ✓; an order with no stop counted as zero; a hand-placed order left out; positions moved reading ✓; S4's
 * symbol clause ignoring the orders; a symbol with no cap refused by the clause.
 */
const LOGIN = 96_440
const US500: GuardInstrument = { price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1, risk_per_trade_bp: null, day_loss_max_bp: null }
const US500_OPENING = deal({ entry: 'IN', symbol: 'US500', price_scale: 10, price_scaled: 68_000, commission_minor: -20, volume_lots_hundredths: 100, broker_time_unix: NOON - 2 * 86_400 })

const plan = (over: Partial<SendPlan> = {}): SendPlan => ({
  id: 'plan-8za6f', day: '2026-10-12', open: true, symbol: 'US500', direction: 'LONG',
  entry_price_scaled: 68_190, stop_price_scaled: 68_151, target_price_scaled: 68_300, volume_lots_hundredths: 2_550,
  scenario_group_id: null, setup_rr_min_hundredths: null, own_orders: NO_ORDERS, stand_ins: NO_STAND_INS, awaiting_trigger: false, target2_price_scaled: null, part1_lots_hundredths: null, ...over,
})
const order = (over: Partial<TerminalOrder> = {}): TerminalOrder => ({
  ticket: 'ORDER:600000001', pending_type: 'BUY_LIMIT', trigger_scaled: null, symbol: 'US500', direction: 'LONG',
  volume_lots_hundredths: 2_670, price_scale: 10, entry_scaled: 68_200, stop_scaled: 68_163, target_scaled: 68_300, ...over,
})
const N7JE2 = order()

const waiting = (orders: readonly TerminalOrder[] = [], more: Partial<PendingFacts> = {}, positions: readonly TerminalPosition[] = []): PendingFacts => ({
  read: { state: 'read', login: LOGIN, orders, positions }, unanswered: [], own_tickets: [], ...more,
})
const dec16 = (more: Parameters<typeof facts>[0] = {}): GuardFacts => facts({
  sod_minor: 974_823, instruments: new Map([['XAUUSD', GOLD], ['US500', US500]]), settings: { prop_open_risk_max_bp: 200 }, ...more,
})
function input(the: SendPlan, guard: GuardFacts, pendings: PendingFacts, deals: readonly Deal[] = [US500_OPENING]): SendFacts {
  return {
    plan: the, today: '2026-10-12', judged: { facts: guard, evaluation: evaluate(guard, []), deals }, accountRrMinHundredths: null, dayEnded: false,
    paused: null, live: [], heartbeat: null, login: LOGIN, switchOn: true, tokenSet: true, pendings,
  }
}
const gate = (facts_: SendFacts, id: GateId) => sendGates(facts_).rows.find((row) => row.gate === id)
/** The same facts at the plan form's moment: none of the press's. */
const formOf = ({ plan: the, today, judged, accountRrMinHundredths, dayEnded, paused }: SendFacts): PlanGateFacts => ({ plan: the, today, judged, accountRrMinHundredths, dayEnded, paused })

describe('S5 counts the orders waiting (2026-12-16)', () => {
  it('the first order alone passes; the second, with the first waiting in MetaTrader, is refused', () => {
    expect(gate(input(plan({ id: 'plan-n7je2', volume_lots_hundredths: 2_670, entry_price_scaled: 68_200, stop_price_scaled: 68_163 }), dec16(), waiting()), 'S5'))
      .toEqual({ gate: 'S5', pass: true, reason: { key: 'prop-ok' } })
    expect(gate(input(plan(), dec16(), waiting()), 'S5')?.pass).toBe(true)
    expect(gate(input(plan(), dec16(), waiting([N7JE2])), 'S5')).toEqual({
      gate: 'S5', pass: false, reason: { key: 'pending-low', n: 1, sum_minor: 10_947, risk_minor: 10_965, limit_minor: 19_496 },
    })
    expect(sendGates(input(plan(), dec16(), waiting([N7JE2]))).risk_minor).toBe(10_965)
  })

  it('the first sent and not yet answered — no ticket, in no snapshot — counts at its ledger risk', () => {
    const unanswered: PendingFacts['unanswered'] = [{ id: 'n7je2abc', symbol: 'US500', direction: 'LONG', risk_minor: 10_947 }]
    expect(gate(input(plan(), dec16(), waiting([], { unanswered })), 'S5')?.reason).toMatchObject({ key: 'pending-low', n: 1, sum_minor: 10_947 })
  })

  it('a hand-placed order counts as the executor’s do; this plan’s own (a replace’s old order) never does', () => {
    const hand = order({ ticket: 'ORDER:700000001', symbol: 'XAUUSD', price_scale: 100, volume_lots_hundredths: 10, entry_scaled: 415_000, stop_scaled: 414_100 })
    const gold = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })
    expect(gate(input(plan(), dec16(), waiting([hand]), [US500_OPENING, gold]), 'S5')?.reason).toMatchObject({ key: 'pending-low', n: 1, sum_minor: 9_000 + 400 }) // 0.10 lot 9.00 from its stop + 2 × 2.00
    expect(gate(input(plan(), dec16(), waiting([N7JE2], { own_tickets: ['ORDER:600000001'] })), 'S5')).toEqual({ gate: 'S5', pass: true, reason: { key: 'prop-ok' } })
  })

  it('positions and orders together: the open risk the guard read, then the orders, then the plan', () => {
    const open = position({ symbol: 'US500', price_scale: 10, entry_scaled: 68_100, stop_scaled: 68_080, volume_lots_hundredths: 100 })
    const opening = deal({ entry: 'IN', symbol: 'US500', price_scale: 10, price_scaled: 68_100, commission_minor: -20, volume_lots_hundredths: 100, position_id: Number(open.ticket.slice(9)), broker_time_unix: NOON - 600 })
    const guard = dec16({ positions: [open], deals: [opening] })
    // The leg: 2.0 points × 1 lot = 2.00, + 0.20 exit = 2.20; with P-N7JE2 waiting 109.47: 111.67, the plan 109.65 → 221.32 > limit.
    expect(gate(input(plan(), guard, waiting([N7JE2]), [opening]), 'S5')?.reason).toEqual({ key: 'pending-low', n: 1, sum_minor: 220 + 10_947, risk_minor: 10_965, limit_minor: 19_496 })
  })

  it('absent is ✖, never ✓ — not read, not asked, another login’s terminal, a position opened since the guard’s read', () => {
    const unread: PendingFacts = { read: { state: 'absent', reason: 'connector' }, unanswered: [], own_tickets: [] }
    expect(gate(input(plan(), dec16(), unread), 'S5')).toEqual({ gate: 'S5', pass: false, reason: { key: 'pending-unread' } })
    expect(gate(input(plan(), dec16(), { ...unread, read: { state: 'absent', reason: 'disconnected' } }), 'S5')?.reason.key).toBe('pending-unread')
    expect(gate(input(plan(), dec16(), { ...unread, read: { state: 'not-asked' } }), 'S5')?.reason.key).toBe('pending-unread')
    expect(gate(input(plan(), dec16(), { ...waiting(), read: { state: 'read', login: 61_000_001, orders: [], positions: [] } }), 'S5')?.reason).toEqual({ key: 'wrong-login', login: 61_000_001 })
    const opened: TerminalPosition = { ticket: 'POSITION:999000001', symbol: 'US500', direction: 'LONG', volume_lots_hundredths: 100, price_scale: 10, entry_scaled: 68_100, stop_scaled: 68_000, target_scaled: null }
    expect(gate(input(plan(), dec16(), waiting([], {}, [opened])), 'S5')).toEqual({ gate: 'S5', pass: false, reason: { key: 'positions-moved' } })
  })

  it('an order not priceable is ✖ with what to name: no stop, no row, another scale, no commission yet', () => {
    expect(gate(input(plan(), dec16(), waiting([order({ stop_scaled: null })])), 'S5')?.reason).toEqual({ key: 'pending-no-stop', ticket: 'ORDER:600000001' })
    expect(gate(input(plan(), dec16(), waiting([order({ symbol: 'US30' })])), 'S5')?.reason).toEqual({ key: 'pending-unpriced', symbol: 'US30' })
    expect(gate(input(plan(), dec16(), waiting([order({ price_scale: 100, entry_scaled: 682_000, stop_scaled: 681_630 })])), 'S5')?.reason)
      .toEqual({ key: 'pending-scale', ticket: 'ORDER:600000001', symbol: 'US500' })
    expect(gate(input(plan(), dec16(), waiting([order({ symbol: 'XAUUSD', price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000 })])), 'S5')?.reason.key).toBe('exit-cost-unknown')
  })

  it('with the firm’s open-risk limit off the clause is off, whatever the read — and the form counts positions only, and says so', () => {
    const off = dec16({ settings: { prop_open_risk_max_bp: null } })
    expect(gate(input(plan(), off, { read: { state: 'absent', reason: 'connector' }, unanswered: [], own_tickets: [] }), 'S5')?.reason.key).toBe('prop-unset')
    const form = formOf(input(plan(), dec16(), waiting([N7JE2])))
    const written = planGates(form)
    expect(written.rows[4]).toEqual({ gate: 'S5', pass: true, reason: { key: 'prop-ok' } })
    expect(written.positions_only).toBe(true)
    expect(planGates({ ...form, judged: input(plan(), off, waiting()).judged }).positions_only).toBe(false)
  })
})

/** 2026-12-15's account: gold, the day started at 10,032.00, XAUUSD capped at 1.50 % → 150.48. */
const DEC15_OPENING = deal({ entry: 'IN', commission_minor: -167, volume_lots_hundredths: 25, position_id: 415_203_304, broker_time_unix: NOON - 3_600 })
const LEG = position({ ticket: 'POSITION:415203304', volume_lots_hundredths: 25, entry_scaled: 370_299, stop_scaled: 369_975, opened_broker_time_unix: NOON - 3_600 })
const capped = (bp: number | null): ReadonlyMap<string, GuardInstrument> => new Map([['XAUUSD', { ...GOLD, day_loss_max_bp: bp }]])
const dec15 = (more: Parameters<typeof facts>[0] = {}): GuardFacts => facts({ sod_minor: 1_003_200, instruments: capped(150), positions: [LEG], deals: [DEC15_OPENING], ...more })
const P9679A = plan({ id: 'plan-9679a', symbol: 'XAUUSD', entry_price_scaled: 370_600, stop_price_scaled: 370_200, target_price_scaled: 371_400, volume_lots_hundredths: 25 })
const goldWaiting = (orders: readonly TerminalOrder[] = []): PendingFacts => waiting(orders, {}, [])
const goldOrder = (over: Partial<TerminalOrder> = {}): TerminalOrder =>
  order({ ticket: 'ORDER:700000002', symbol: 'XAUUSD', price_scale: 100, volume_lots_hundredths: 5, entry_scaled: 415_000, stop_scaled: 414_000, ...over })

describe('S4’s symbol clause (2026-12-15)', () => {
  it('refuses the second leg: the cap less the day’s loss on the symbol and its open leg is below the plan’s risk', () => {
    expect(gate(input(P9679A, dec15(), goldWaiting(), [DEC15_OPENING]), 'S4')).toEqual({
      gate: 'S4', pass: false, reason: { key: 'symbol-low', symbol: 'XAUUSD', room_minor: 15_048 - 167 - 8_267, risk_minor: 10_334 },
    })
  })

  it('counts the symbol’s orders waiting at the send — and only the symbol’s', () => {
    const flat = facts({ sod_minor: 1_003_200, instruments: capped(150) })
    const small = plan({ ...P9679A, volume_lots_hundredths: 10, stop_price_scaled: 370_000 }) // 6.00 × 0.10 = 60.00 + 2 × 0.67 = 61.34
    const deals = [DEC15_OPENING]
    expect(gate(input(small, flat, goldWaiting(), deals), 'S4')?.pass).toBe(true)
    // An order on the symbol, 0.10 lot 10.00 from its stop, risking 100.00 + 2 × 0.67 = 101.34, waits: 150.48 − 101.34 = 49.14 < 61.34.
    const big = goldOrder({ volume_lots_hundredths: 10 })
    expect(gate(input(small, flat, goldWaiting([big]), deals), 'S4')?.reason).toEqual({ key: 'symbol-low', symbol: 'XAUUSD', room_minor: 15_048 - 10_134, risk_minor: 6_134 })
    expect(gate(input(small, flat, goldWaiting([order()]), [...deals, US500_OPENING]), 'S4')?.pass).toBe(true)
    expect(gate(input(small, flat, goldWaiting([goldOrder({ stop_scaled: null })]), deals), 'S4')?.reason).toEqual({ key: 'pending-no-stop', ticket: 'ORDER:700000002' })
    expect(gate(input(small, flat, { read: { state: 'absent', reason: 'terminal' }, unanswered: [], own_tickets: [] }, deals), 'S4')?.reason.key).toBe('pending-unread')
  })

  it('a symbol with no cap is judged by the account alone; a leg with no stop makes the symbol’s room unknown', () => {
    expect(gate(input(P9679A, dec15({ instruments: capped(null) }), goldWaiting(), [DEC15_OPENING]), 'S4')).toEqual({ gate: 'S4', pass: true, reason: { key: 'budget-unset' } })
    expect(gate(input(P9679A, dec15({ instruments: capped(null) }), { read: { state: 'absent', reason: 'connector' }, unanswered: [], own_tickets: [] }, [DEC15_OPENING]), 'S4')?.pass).toBe(true)
    const stopless = dec15({ positions: [{ ...LEG, stop_scaled: null }] })
    expect(gate(input(P9679A, stopless, goldWaiting(), [DEC15_OPENING]), 'S4')?.reason.key).toBe('budget-unknown')
  })

  it('the account’s own day first: its budget short says so before the symbol’s', () => {
    expect(gate(input(P9679A, dec15({ settings: { budget_bp: 50 } }), goldWaiting(), [DEC15_OPENING]), 'S4')?.reason.key).toBe('budget-low')
  })

  it('the form counts the symbol’s positions only, and says so', () => {
    const form = formOf(input(P9679A, dec15(), goldWaiting([goldOrder()]), [DEC15_OPENING]))
    const written = planGates(form)
    expect(written.rows[3]?.reason).toEqual({ key: 'symbol-low', symbol: 'XAUUSD', room_minor: 15_048 - 167 - 8_267, risk_minor: 10_334 })
    expect(written.positions_only).toBe(true)
  })
})
