import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import type { GuardFacts } from '../live-guard/facts.ts'
import { deal, facts, GOLD, NOON } from '../live-guard/test-facts.ts'
import { planGates, type PlanGateFacts } from './plan-gates.ts'
import { NO_STAND_INS } from './one-order-gate.ts'
import { NO_ORDERS } from './plan-orders.ts'
import { sendGates, type SendFacts, type SendPlan } from './send-gates.ts'
import { NOT_ASKED } from './waiting.ts'

/**
 * **S3 with a symbol's frame** (RISK-FRAME-1, D-1207; the executor spec §4.1 as amended; the plan's §2.3), on
 * `send-gates.test.ts`' account and plan: 10,000.00 at the day's start, the account's 1 % → 100.00; long 0.05 lot XAUUSD,
 * 10.00 to the stop → 50.00 to the stop, 52.00 with two sides of a 1.00 commission. The figures are test numbers (C14).
 *
 * Red-proofs, each against this file alone: S3 passing a plan above its symbol's limit; the symbol's clause measured with
 * the exit cost; the symbol's figure used where it is above the account's.
 */
const PLAN: SendPlan = {
  id: 'plan-1', day: '2026-10-12', open: true, symbol: 'XAUUSD', direction: 'LONG',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5,
  scenario_group_id: null, setup_rr_min_hundredths: null, own_orders: NO_ORDERS, stand_ins: NO_STAND_INS, awaiting_trigger: false, target2_price_scaled: null, part1_lots_hundredths: null,
}
const OLD_OPENING = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })

const framed = (bp: number | null, more: Parameters<typeof facts>[0] = {}): GuardFacts =>
  facts({ instruments: new Map([['XAUUSD', { ...GOLD, risk_per_trade_bp: bp }]]), ...more })
const formOf = (guard: GuardFacts, plan: SendPlan = PLAN): PlanGateFacts => ({
  plan, today: '2026-10-12', judged: { facts: guard, evaluation: evaluate(guard, []), deals: [OLD_OPENING] }, accountRrMinHundredths: 200, dayEnded: false, paused: null,
})
const input = (guard: GuardFacts, plan: SendPlan = PLAN): SendFacts => ({ ...formOf(guard, plan), live: [], heartbeat: null, login: null, switchOn: true, tokenSet: true, pendings: NOT_ASKED })
const s3Of = (facts_: SendFacts) => sendGates(facts_).rows.find((row) => row.gate === 'S3')

describe('S3 on a framed symbol', () => {
  it('passes 50.00 to the stop within its 0.50 % (50.00), and names the account’s clause with the commissions', () => {
    expect(s3Of(input(framed(50)))).toEqual({
      gate: 'S3', pass: true,
      reason: { key: 'risk-ok-symbol', symbol: 'XAUUSD', distance_minor: 5_000, symbol_cap_minor: 5_000, risk_minor: 5_200, cap_minor: 10_000 },
    })
  })

  it('refuses a plan above its symbol’s limit, measured to the stop — the commissions are not the symbol’s', () => {
    expect(s3Of(input(framed(40)))).toEqual({ gate: 'S3', pass: false, reason: { key: 'risk-above-symbol', symbol: 'XAUUSD', distance_minor: 5_000, cap_minor: 4_000 } })
    expect(sendGates(input(framed(40))).risk_minor).toBe(5_200)
  })

  it('still refuses by the account’s clause, with the exit cost: 0.10 lot is 100.00 to the stop within a 1.50 % frame, 104.00 with it', () => {
    const ten = { ...PLAN, volume_lots_hundredths: 10 }
    expect(s3Of(input(framed(150), ten))?.reason).toEqual({ key: 'risk-above', risk_minor: 10_400, cap_minor: 10_000 })
  })

  it('never lets the symbol’s figure above the account’s widen it: 1.50 % on a 1 % account judges by 100.00', () => {
    const eleven = { ...PLAN, volume_lots_hundredths: 11 }
    expect(s3Of(input(framed(150, { limits: { risk_pct_max_bp: null } }), eleven))?.reason).toMatchObject({ key: 'risk-ok-symbol', symbol_cap_minor: 15_000, cap_minor: null })
    expect(s3Of(input(framed(150), eleven))?.reason).toEqual({ key: 'risk-above-symbol', symbol: 'XAUUSD', distance_minor: 11_000, cap_minor: 10_000 })
  })

  it('halves the symbol’s limit while R8 holds, as the account’s', () => {
    const inDrawdown = framed(80, { history: { pnl_minor: -40_000, peak_pnl_minor: 0 } })
    expect(s3Of(input(inDrawdown))?.reason).toMatchObject({ key: 'risk-above-symbol', cap_minor: 4_000 })
  })

  it('is today’s S3 on a symbol with no frame', () => {
    expect(s3Of(input(framed(null)))?.reason).toEqual({ key: 'risk-ok', risk_minor: 5_200, cap_minor: 10_000 })
    expect(s3Of(input(framed(null, { limits: { risk_pct_max_bp: null } })))?.reason).toEqual({ key: 'risk-unset', risk_minor: 5_200 })
  })

  it('offers the size that fixes the symbol’s clause, to the stop: 0.04 lot is 40.00 within 40.00', () => {
    expect(planGates(formOf(framed(40))).lots_at_cap_hundredths).toBe(4)
  })
})
