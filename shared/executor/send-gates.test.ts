import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import { DAY_START, deal, facts, NOON, position } from '../live-guard/test-facts.ts'
import type { GuardFacts } from '../live-guard/facts.ts'
import { expiryOf, redDayGate } from './day-gates.ts'
import { NO_STAND_INS, type StandIns } from './one-order-gate.ts'
import { NO_ORDERS, ownOrdersOf } from './plan-orders.ts'
import { sendGates, type GateId, type SendFacts, type SendPlan } from './send-gates.ts'

/**
 * **S1–S10, each red and each green** (spec §4.1, EXEC-1 item 3; S10's own cases in `stack-gate.test.ts`), worked against the live guard's own fixture account:
 * 10,000.00 at the day's start, 2 % daily limit (200.00), 1 % per trade (100.00), gold at 100.00 per point per lot.
 *
 * The plan: long 0.05 lot XAUUSD, entry 4150.00, stop 4140.00, target 4170.00 → 50.00 to the stop, plus two sides of a
 * 1.00-per-0.05-lot commission = 52.00; R:R 2.00. Noon on 2026-10-12, broker clock.
 */
const PLAN: SendPlan = {
  id: 'plan-1', day: '2026-10-12', open: true, symbol: 'XAUUSD', direction: 'LONG',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5,
  scenario_group_id: null, setup_rr_min_hundredths: null, own_orders: NO_ORDERS, stand_ins: NO_STAND_INS, awaiting_trigger: false, target2_price_scaled: null, part1_lots_hundredths: null,
}

/** The read's newest XAUUSD opening, two days back: 1.00 for 0.05 lot — the commission the plan's exit cost reserves. */
const OLD_OPENING = deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })

function judgedOf(guard: GuardFacts): SendFacts['judged'] {
  return { facts: guard, evaluation: evaluate(guard, []), deals: [OLD_OPENING] }
}

function input(over: Partial<SendFacts> = {}, guard: GuardFacts = facts()): SendFacts {
  return {
    plan: PLAN, today: '2026-10-12', judged: judgedOf(guard), accountRrMinHundredths: 200, dayEnded: false, paused: null, live: [],
    heartbeat: { beat: { login: 96_440, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.00' }, age_ms: 4_000 },
    login: 96_440, switchOn: true, tokenSet: true, pendings: NOTHING_WAITING, ...over,
  }
}

/** MetaTrader read at the press, this login, nothing waiting (RISK-FRAME-1 session 2, D-1209). */
const NOTHING_WAITING: SendFacts['pendings'] = { read: { state: 'read', login: 96_440, orders: [], positions: [] }, unanswered: [], own_tickets: [] }

const gate = (verdict: ReturnType<typeof sendGates>, id: GateId) => verdict.rows.find((row) => row.gate === id)

describe('the plan that may go', () => {
  it('passes all ten, and names its risk with the exit cost', () => {
    const verdict = sendGates(input())
    expect(verdict.rows.map((row) => [row.gate, row.pass])).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10'].map((id) => [id, true]))
    expect(verdict.sendable).toBe(true)
    expect(verdict.risk_minor).toBe(5_200)
  })
})

describe('S1 — complete, on its sides, open, today', () => {
  it('names what is missing', () => {
    expect(gate(sendGates(input({ plan: { ...PLAN, target_price_scaled: null, volume_lots_hundredths: null } })), 'S1')?.reason).toEqual({ key: 'incomplete', missing: ['target', 'lots'] })
  })
  it('refuses a stop or a target on the wrong side', () => {
    expect(gate(sendGates(input({ plan: { ...PLAN, stop_price_scaled: 415_500 } })), 'S1')?.reason.key).toBe('stop-side')
    expect(gate(sendGates(input({ plan: { ...PLAN, direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 416_500 } })), 'S1')?.reason.key).toBe('target-side')
  })
  it('refuses a plan that is no longer open', () => {
    expect(gate(sendGates(input({ plan: { ...PLAN, open: false } })), 'S1')?.reason.key).toBe('not-open')
  })
  it('refuses yesterday’s plan — kept open or not (PLAN-SWEEP item 4) — and any plan when today is unknown', () => {
    expect(gate(sendGates(input({ plan: { ...PLAN, day: '2026-10-11' } })), 'S1')?.reason).toEqual({ key: 'not-today', plan_day: '2026-10-11' })
    expect(gate(sendGates(input({ today: null })), 'S1')?.pass).toBe(false)
  })
  // UX-8 A2 (D-978). Red-proof, this file alone: the `awaiting-trigger` line taken out of `s1` — the whole plan went.
  it('refuses a prep-born plan before «تریگر زد», however whole its figures, and says that first — the rows stay ten', () => {
    const verdict = sendGates(input({ plan: { ...PLAN, awaiting_trigger: true } }))
    expect(gate(verdict, 'S1')).toEqual({ gate: 'S1', pass: false, reason: { key: 'awaiting-trigger' } })
    expect([verdict.sendable, verdict.rows.length]).toEqual([false, 10])
    expect(gate(sendGates(input({ plan: { ...PLAN, awaiting_trigger: true, target_price_scaled: null } })), 'S1')?.reason).toEqual({ key: 'awaiting-trigger' })
  })
})

describe('S2 — R:R, the setup’s minimum before the account’s', () => {
  it('passes 2.00 against the account’s 2.00, refuses it against a setup’s 2.50', () => {
    expect(gate(sendGates(input()), 'S2')?.reason).toEqual({ key: 'rr-ok', rr_hundredths: 200, min_hundredths: 200, source: 'account' })
    expect(gate(sendGates(input({ plan: { ...PLAN, setup_rr_min_hundredths: 250 } })), 'S2')?.reason).toEqual({ key: 'rr-below', rr_hundredths: 200, min_hundredths: 250, source: 'setup' })
  })
  it('with no minimum anywhere it passes, and says so', () => {
    expect(gate(sendGates(input({ accountRrMinHundredths: null })), 'S2')).toEqual({ gate: 'S2', pass: true, reason: { key: 'rr-unset', rr_hundredths: 200 } })
  })
})

describe('S3 — the per-trade risk', () => {
  it('refuses a plan above R4’s 100.00, and above the halved 50.00 while R8 holds', () => {
    expect(gate(sendGates(input({ plan: { ...PLAN, volume_lots_hundredths: 10 } })), 'S3')?.reason).toEqual({ key: 'risk-above', risk_minor: 10_400, cap_minor: 10_000 })
    const inDrawdown = facts({ history: { pnl_minor: -40_000, peak_pnl_minor: 0 } })
    expect(gate(sendGates(input({}, inDrawdown)), 'S3')?.reason).toMatchObject({ key: 'risk-above', cap_minor: 5_000 })
  })
  it('an unknown exit cost or an unpriced symbol is ✖, never a guess', () => {
    const noReference = input()
    expect(gate(sendGates({ ...noReference, judged: noReference.judged === null ? null : { ...noReference.judged, deals: [] } }), 'S3')?.reason.key).toBe('exit-cost-unknown')
    expect(gate(sendGates(input({ plan: { ...PLAN, symbol: 'US30' } })), 'S3')?.reason.key).toBe('unpriced')
  })
  it('the simulator’s broker charges nothing: with no deal yet its zero prices the plan, 50.00; his journal’s still refuses (D-747)', () => {
    const fresh = input()
    const noDeals = { ...fresh, judged: fresh.judged === null ? null : { ...fresh.judged, deals: [] } }
    expect(gate(sendGates({ ...noDeals, commissionFallback: null }), 'S3')?.reason.key).toBe('exit-cost-unknown')
    const sim = sendGates({ ...noDeals, commissionFallback: { paid_minor: 0, volume_lots_hundredths: 100 } })
    expect(gate(sim, 'S3')?.reason).toEqual({ key: 'risk-ok', risk_minor: 5_000, cap_minor: 10_000 })
    // A deal of his own, once there is one, is read before the fallback — as in his journal.
    expect(sendGates({ ...fresh, commissionFallback: { paid_minor: 0, volume_lots_hundredths: 100 } }).risk_minor).toBe(5_200)
  })
})

describe('S4 — the day’s budget and its limit', () => {
  it('refuses when R9’s room is below the plan’s risk, and when the daily limit is reached', () => {
    const tight = facts({ settings: { budget_bp: 50 } }) // 50.00 of room, 52.00 asked
    expect(gate(sendGates(input({}, tight)), 'S4')?.reason).toEqual({ key: 'budget-low', room_minor: 5_000, risk_minor: 5_200 })
    const lost = facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] })
    expect(gate(sendGates(input({}, lost)), 'S4')?.reason.key).toBe('daily-limit-reached')
  })
  it('passes with room, and with no budget set', () => {
    expect(gate(sendGates(input({}, facts({ settings: { budget_bp: 200 } }))), 'S4')?.reason).toEqual({ key: 'budget-ok', room_minor: 20_000, risk_minor: 5_200 })
    expect(gate(sendGates(input()), 'S4')?.reason.key).toBe('budget-unset')
  })
})

describe('S5 — the prop firm’s rooms', () => {
  it('refuses when the open-risk room is below the plan’s risk; passes with every prop rule off', () => {
    const prop = facts({ settings: { prop_open_risk_max_bp: 50 } }) // 50.00 of 10,000.00
    expect(gate(sendGates(input({}, prop)), 'S5')?.reason).toEqual({ key: 'prop-low', which: 'open-risk', room_minor: 5_000, risk_minor: 5_200 })
    expect(gate(sendGates(input()), 'S5')?.reason.key).toBe('prop-unset')
    expect(gate(sendGates(input({}, facts({ settings: { prop_open_risk_max_bp: 100 } }))), 'S5')?.reason.key).toBe('prop-ok')
  })
})

describe('S6 — the day’s rules', () => {
  // PAUSE-1 (D-1121): the journal's own fact, second — right after his «پایان روز», before `no-facts`.
  it('«مکث»: timed or open; after «پایان روز»; refused even with the day unread; never sendable', () => {
    expect(gate(sendGates(input({ paused: { until_broker_unix: NOON + 1_800 } })), 'S6')?.reason).toEqual({ key: 'paused', until_broker_unix: NOON + 1_800 })
    expect(gate(sendGates(input({ paused: { until_broker_unix: null } })), 'S6')?.reason).toEqual({ key: 'paused', until_broker_unix: null })
    expect(gate(sendGates(input({ paused: { until_broker_unix: null }, dayEnded: true })), 'S6')?.reason.key).toBe('day-ended')
    expect(gate(sendGates(input({ paused: { until_broker_unix: null }, judged: null })), 'S6')?.reason.key).toBe('paused')
    expect(sendGates(input({ paused: { until_broker_unix: null } })).sendable).toBe(false)
    expect(gate(sendGates(input()), 'S6')?.pass).toBe(true)
  })


  it('his «پایان روز», the mood gate, the day’s last trade, the revenge window, his hours, the last quarter hour', () => {
    expect(gate(sendGates(input({ dayEnded: true })), 'S6')?.reason.key).toBe('day-ended')
    const greedy = facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] })
    expect(gate(sendGates(input({}, greedy)), 'S6')?.reason).toEqual({ key: 'mood-gate', mood: 'GREEDY' })
    const two = facts({ settings: { max_trades_per_day: 1 }, deals: [deal({ entry: 'IN', broker_time_unix: NOON - 7200 })] })
    expect(gate(sendGates(input({}, two)), 'S6')?.reason).toEqual({ key: 'max-trades', n: 1, max: 1 })
    const loss = facts({ deals: [deal({ entry: 'OUT', profit_minor: -3_000, broker_time_unix: NOON - 300 })] }) // revenge 15 min
    expect(gate(sendGates(input({}, loss)), 'S6')?.reason).toEqual({ key: 'revenge', until_broker_unix: NOON - 300 + 900 })
    const hours = facts({ settings: { allowed_from_minute: 0, allowed_to_minute: 60 } })
    expect(gate(sendGates(input({}, hours)), 'S6')?.reason.key).toBe('hours')
    const late = facts({ now: DAY_START + 86_400 - 600 })
    expect(gate(sendGates(input({}, late)), 'S6')?.reason.key).toBe('near-rollover')
  })
  it('a loss older than the window, or a winner, opens none', () => {
    const old = facts({ deals: [deal({ entry: 'OUT', profit_minor: -3_000, broker_time_unix: NOON - 3_600 }), deal({ entry: 'OUT', profit_minor: 5_000, broker_time_unix: NOON - 60 })] })
    expect(gate(sendGates(input({}, old)), 'S6')?.pass).toBe(true)
  })
})

describe('S7 — one live order', () => {
  const orders = (...statuses: ('PLACED' | 'EXPIRED' | 'FILLED')[]) => ownOrdersOf(statuses.map((status) => ({
    id: 'ord00001', status, refusal: null, retcode: null, cancel_id: null, expires_broker: '2026-10-12T13:00:00', created_at: '2026-10-12T09:00:00.000Z', order_ticket: null,
    doubt: null, settled_by: null,
  })))
  it('says the plan’s own orders (UX-9: sent again after an unfilled end, never beside a live one or after a fill)', () => {
    expect(gate(sendGates(input({ plan: { ...PLAN, own_orders: orders('PLACED') } })), 'S7')?.reason).toEqual({ key: 'plan-live', expires_broker: '2026-10-12T13:00:00' })
    expect(gate(sendGates(input({ plan: { ...PLAN, own_orders: orders('FILLED') } })), 'S7')).toMatchObject({ pass: false, reason: { key: 'plan-filled' } })
    expect(gate(sendGates(input({ plan: { ...PLAN, own_orders: orders('EXPIRED') } })), 'S7')).toMatchObject({ pass: true, reason: { key: 'resend', last: 'EXPIRED' } })
    expect(gate(sendGates(input({ plan: { ...PLAN, own_orders: NO_ORDERS } })), 'S7')).toMatchObject({ pass: true, reason: { key: 'no-live' } })
  })

  it('refuses one while its either/or alternative has one — after its own ended orders too', () => {
    const grouped = input({ plan: { ...PLAN, scenario_group_id: 'g-1', own_orders: orders('EXPIRED') }, live: [{ plan_card_id: 'plan-2', scenario_group_id: 'g-1' }] })
    expect(gate(sendGates(grouped), 'S7')?.reason.key).toBe('sibling-live')
    expect(gate(sendGates(input({ live: [{ plan_card_id: 'plan-3', scenario_group_id: 'g-9' }] })), 'S7')?.pass).toBe(true)
  })

  it('refuses what stands in its place (D-1273), each after what was refused before it; nothing standing, it passes as it did', () => {
    const s7 = (alternative: 'filled' | 'unread' | 'none', held_by_hand: boolean, more: Partial<SendFacts['plan']> = {}, live: SendFacts['live'] = []) =>
      gate(sendGates(input({ plan: { ...PLAN, scenario_group_id: 'g-1', stand_ins: { ...NO_STAND_INS, alternative, held_by_hand }, ...more }, live })), 'S7')
    expect(s7('none', false)).toEqual({ gate: 'S7', pass: true, reason: { key: 'no-live' } })
    expect(s7('none', false, { own_orders: orders('EXPIRED') })).toEqual({ gate: 'S7', pass: true, reason: { key: 'resend', last: 'EXPIRED' } })
    expect(s7('filled', true)).toEqual({ gate: 'S7', pass: false, reason: { key: 'sibling-filled' } })
    expect(s7('unread', true)).toEqual({ gate: 'S7', pass: false, reason: { key: 'sibling-unread' } })
    expect(s7('none', true)).toEqual({ gate: 'S7', pass: false, reason: { key: 'by-hand' } })
    expect(s7('filled', true, {}, [{ plan_card_id: 'plan-2', scenario_group_id: 'g-1' }])?.reason.key).toBe('sibling-live')
    expect(s7('filled', true, { own_orders: orders('PLACED') })?.reason.key).toBe('plan-live')
  })

  it('refuses an alternative held by hand, and a plan that holds a ticket (D-1274), in one fixed order', () => {
    const ALL: StandIns = { alternative: 'filled', held_by_hand: true, alternative_held: true, holds_ticket: true }
    const s7 = (stand_ins: StandIns) => gate(sendGates(input({ plan: { ...PLAN, scenario_group_id: 'g-1', stand_ins } })), 'S7')
    expect(s7({ ...NO_STAND_INS, alternative_held: true })).toEqual({ gate: 'S7', pass: false, reason: { key: 'sibling-by-hand' } })
    expect(s7({ ...NO_STAND_INS, holds_ticket: true })).toEqual({ gate: 'S7', pass: false, reason: { key: 'ticketed' } })
    const said = [ALL, { ...ALL, alternative: 'unread' as const }, { ...ALL, alternative: 'none' as const }, { ...ALL, alternative: 'none' as const, alternative_held: false }]
    expect(said.map((one) => s7(one)?.reason.key)).toEqual(['sibling-filled', 'sibling-unread', 'sibling-by-hand', 'ticketed'])
  })
})

describe('S8 — the guard and the EA are there', () => {
  it('a heartbeat 31 s old is stale; 29 s is not; a disabled EA or another login is ✖', () => {
    const beat = { login: 96_440, mode: 'LIVE' as const, enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.00' }
    expect(gate(sendGates(input({ heartbeat: { beat, age_ms: 29_000 } })), 'S8')?.reason).toEqual({ key: 'healthy', mode: 'LIVE', version: '1.00' })
    expect(gate(sendGates(input({ heartbeat: { beat, age_ms: 31_000 } })), 'S8')?.reason.key).toBe('heartbeat-stale')
    expect(gate(sendGates(input({ heartbeat: null })), 'S8')?.reason.key).toBe('heartbeat-stale')
    expect(gate(sendGates(input({ heartbeat: { beat: { ...beat, enabled: false }, age_ms: 1_000 } })), 'S8')?.reason.key).toBe('ea-disabled')
    expect(gate(sendGates(input({ heartbeat: { beat: { ...beat, login: 61_000_001 }, age_ms: 1_000 } })), 'S8')?.reason).toEqual({ key: 'wrong-login', login: 61_000_001 })
  })

  it('the terminal’s «Algo Trading» off is ✖ before the press — and a heartbeat that does not say is ✖ too (WRAP-3-LIVE item 1)', () => {
    const beat = { login: 96_440, mode: 'LIVE' as const, enabled: true, trade_allowed: false, magic: 26_102_201, version: '1.01' }
    expect(gate(sendGates(input({ heartbeat: { beat, age_ms: 1_000 } })), 'S8')).toEqual({ gate: 'S8', pass: false, reason: { key: 'algo-off' } })
    expect(gate(sendGates(input({ heartbeat: { beat: { ...beat, trade_allowed: null }, age_ms: 1_000 } })), 'S8')?.reason.key).toBe('algo-off')
  })
})

describe('S9 — his switch and the token', () => {
  it('off, no token, no login — each ✖', () => {
    expect(gate(sendGates(input({ switchOn: false })), 'S9')?.reason.key).toBe('switch-off')
    expect(gate(sendGates(input({ tokenSet: false })), 'S9')?.reason.key).toBe('no-token')
    expect(gate(sendGates(input({ login: null })), 'S9')?.reason.key).toBe('no-login')
  })
})

describe('absent facts are ✖, never ✓', () => {
  it('with no judging, S3–S6, S8 and S10 refuse; S1, S2, S7 and S9 still read the plan', () => {
    const verdict = sendGates(input({ judged: null }))
    expect(verdict.sendable).toBe(false)
    expect(verdict.rows.filter((row) => !row.pass).map((row) => row.gate)).toEqual(['S3', 'S4', 'S5', 'S6', 'S8', 'S10'])
    expect(verdict.risk_minor).toBeNull()
  })
  it('a budget set but its use unknown — a position with no stop — is not room', () => {
    const stopless = facts({ settings: { budget_bp: 200 }, positions: [position({ stop_scaled: null })] })
    expect(gate(sendGates(input({}, stopless)), 'S4')).toEqual({ gate: 'S4', pass: false, reason: { key: 'budget-unknown' } })
  })
  it('with today’s deals unread, the budget and the day are not called open', () => {
    const verdict = sendGates(input({}, facts({ today: 'unread', settings: { budget_bp: 200 } })))
    expect(gate(verdict, 'S4')?.pass).toBe(false)
    expect(gate(verdict, 'S6')?.pass).toBe(false)
  })
})

describe('expiry', () => {
  it('60 minutes after the send, capped at the broker’s midnight − 15 minutes, none in the last quarter hour', () => {
    expect(expiryOf(NOON)).toBe(NOON + 3_600)
    expect(expiryOf(DAY_START + 86_400 - 1_800)).toBe(DAY_START + 86_400 - 900)
    expect(expiryOf(DAY_START + 86_400 - 900)).toBeNull()
  })
})

describe('E-6 — the first red day gate removes the live orders', () => {
  const judged = (guard: GuardFacts) => ({ facts: guard, evaluation: evaluate(guard, []) })
  it('in the spec’s order: R1, R6, R29, R9, the day’s end', () => {
    expect(redDayGate(judged(facts()), false, [5_200])).toBeNull()
    expect(redDayGate(judged(facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] })), true, [])).toBe('GATE_R1')
    expect(redDayGate(judged(facts({ settings: { max_trades_per_day: 1 }, deals: [deal({ entry: 'IN' })] })), true, [])).toBe('GATE_R6')
    expect(redDayGate(judged(facts({ moods: [{ mood: 'ANGRY', at: '2026-10-12T08:00:00.000Z' }] })), true, [])).toBe('GATE_R29')
    expect(redDayGate(judged(facts({ settings: { budget_bp: 50 } })), true, [5_200])).toBe('GATE_R9')
    expect(redDayGate(judged(facts({ settings: { budget_bp: 50 } })), false, [4_000])).toBeNull()
    expect(redDayGate(judged(facts()), true, [])).toBe('DAY_END')
  })
  it('an unread day is not a red one', () => {
    expect(redDayGate(judged(facts({ today: 'unread', settings: { max_trades_per_day: 1 } })), false, [5_200])).toBeNull()
  })
})
