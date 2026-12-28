import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import { DAY_START, deal, facts, NOON, position } from '../live-guard/test-facts.ts'
import type { GuardFacts } from '../live-guard/facts.ts'
import { planGates, type PlanGateFacts } from './plan-gates.ts'
import { NO_STAND_INS } from './one-order-gate.ts'
import { NO_ORDERS } from './plan-orders.ts'
import { sendGates, type GateReason, type SendFacts, type SendPlan } from './send-gates.ts'

/**
 * **One evaluator, two moments** (PLAN-2 item 3, D-765): for the same plan and the same day, the form's row and the
 * dialog's row are the same verdict — except where the dialog's reason is one only the press can know. Worked over
 * every gate fixture of `send-gates.test.ts`, crossed with plans that break each of S1–S3 in turn.
 */
const PLAN: SendPlan = {
  id: 'plan-1', day: '2026-10-12', open: true, symbol: 'XAUUSD', direction: 'LONG',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5,
  scenario_group_id: null, setup_rr_min_hundredths: null, own_orders: NO_ORDERS, stand_ins: NO_STAND_INS, awaiting_trigger: false, target2_price_scaled: null, part1_lots_hundredths: null,
}
const OLD_OPENING = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })

const GUARDS: readonly (GuardFacts | null)[] = [
  facts(),
  facts({ settings: { budget_bp: 50 } }),
  facts({ settings: { budget_bp: 200 } }),
  facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }),
  facts({ settings: { prop_open_risk_max_bp: 50 } }),
  facts({ settings: { prop_open_risk_max_bp: 100 } }),
  facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }),
  facts({ settings: { max_trades_per_day: 1 }, deals: [deal({ entry: 'IN', broker_time_unix: NOON - 7200 })] }),
  facts({ deals: [deal({ entry: 'OUT', profit_minor: -3_000, broker_time_unix: NOON - 300 })] }),
  facts({ settings: { allowed_from_minute: 0, allowed_to_minute: 60 } }),
  facts({ now: DAY_START + 86_400 - 600 }),
  facts({ settings: { budget_bp: 200 }, positions: [position({ stop_scaled: null })] }),
  facts({ today: 'unread', settings: { budget_bp: 200 } }),
  null,
]

const PLANS: readonly SendPlan[] = [
  PLAN,
  { ...PLAN, volume_lots_hundredths: 10 },
  { ...PLAN, target_price_scaled: null, volume_lots_hundredths: null },
  { ...PLAN, stop_price_scaled: 415_500 },
  { ...PLAN, direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 416_500 },
  { ...PLAN, open: false },
  { ...PLAN, day: '2026-10-11' },
  { ...PLAN, setup_rr_min_hundredths: 250 },
  { ...PLAN, symbol: 'US30' },
]

const SEND_MOMENT: readonly GateReason['key'][] = ['not-open', 'not-today', 'near-rollover']

function both(plan: SendPlan, guard: GuardFacts | null, over: Partial<PlanGateFacts> = {}): { send: SendFacts; form: PlanGateFacts } {
  const form: PlanGateFacts = {
    plan, today: '2026-10-12', judged: guard === null ? null : { facts: guard, evaluation: evaluate(guard, []), deals: [OLD_OPENING] },
    accountRrMinHundredths: 200, dayEnded: false, paused: null, ...over,
  }
  const pendings = { read: { state: 'read', login: 96_440, orders: [], positions: [] }, unanswered: [], own_tickets: [] } as const
  return { send: { ...form, live: [], heartbeat: null, login: 96_440, switchOn: true, tokenSet: true, pendings }, form }
}

describe('the plan form’s rows are the send dialog’s rows', () => {
  it('for every fixture, S1–S6 give the same verdict unless the dialog’s reason belongs to the press', () => {
    let compared = 0
    for (const guard of GUARDS) {
      for (const plan of PLANS) {
        for (const over of [{}, { dayEnded: true }, { accountRrMinHundredths: null }, { paused: { until_broker_unix: null } }]) { // PAUSE-1: the plan's moment says the pause too
          const { send, form } = both(plan, guard, over)
          const dialog = sendGates(send)
          const written = planGates(form)
          expect(written.rows.map((row) => row.gate)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6'])
          expect(written.risk_minor).toBe(dialog.risk_minor)
          for (const row of written.rows) {
            const twin = dialog.rows.find((one) => one.gate === row.gate)
            if (twin === undefined) throw new Error(`no ${row.gate} in the dialog`)
            if (SEND_MOMENT.includes(twin.reason.key)) continue
            expect(row).toEqual(twin)
            compared += 1
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(GUARDS.length * PLANS.length * 3 * 5)
  })

  it('leaves out what only the press can know: open, today, the rollover — and S7–S9 entirely', () => {
    expect(planGates(both({ ...PLAN, open: false, day: '2026-10-11' }, facts()).form).rows[0]).toEqual({ gate: 'S1', pass: true, reason: { key: 'complete' } })
    const late = planGates(both(PLAN, facts({ now: DAY_START + 86_400 - 600 })).form).rows[5]
    expect(late).toEqual({ gate: 'S6', pass: true, reason: { key: 'day-ok' } })
  })

  it('an absent day is ✖ in the form too, never ✓ — S1 and S2 still read the plan', () => {
    const rows = planGates(both(PLAN, null).form).rows
    expect(rows.filter((row) => !row.pass).map((row) => row.gate)).toEqual(['S3', 'S4', 'S5', 'S6'])
  })

  it('under a ✖ S3, names the largest size within the cap, exit cost included — and nothing under any other row', () => {
    // 0.10 lot risks 104.00 over a 100.00 cap; 0.09 risks 90.00 + two sides of 1.80 = 93.60.
    const over = planGates(both({ ...PLAN, volume_lots_hundredths: 10 }, facts()).form)
    expect(over.rows[2]?.reason).toEqual({ key: 'risk-above', risk_minor: 10_400, cap_minor: 10_000 })
    expect(over.lots_at_cap_hundredths).toBe(9)
    expect(planGates(both(PLAN, facts()).form).lots_at_cap_hundredths).toBeNull()
    expect(planGates(both({ ...PLAN, volume_lots_hundredths: 10 }, null).form).lots_at_cap_hundredths).toBeNull()
  })

  it('counts the lot step from zero, as the size and the ceiling do — never from the minimum lot, never below it (SIZE-CEIL-1)', () => {
    const guard = facts()
    const gold = guard.instruments.get('XAUUSD')
    if (gold === undefined) throw new Error('the fixture defines no gold')
    // Minimum 0.03, step 0.02: a size is 0.04, 0.06, 0.08 … From the minimum it was 0.09, which no size of the app's ever is.
    const stepped = { ...guard, instruments: new Map(guard.instruments).set('XAUUSD', { ...gold, min_lot: 3, lot_step: 2 }) }
    expect(planGates(both({ ...PLAN, volume_lots_hundredths: 11 }, stepped).form).lots_at_cap_hundredths).toBe(8)
    const tight = { ...guard, instruments: new Map(guard.instruments).set('XAUUSD', { ...gold, min_lot: 11, lot_step: 2 }) }
    expect(planGates(both({ ...PLAN, volume_lots_hundredths: 11 }, tight).form).lots_at_cap_hundredths).toBeNull()
  })
})
