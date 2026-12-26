import { describe, expect, it } from 'vitest'

import { exampleLook } from './example-look.ts'
import type { LiveFacts } from './facts.ts'
import { STATE_KEYS, type LiveState } from './schema.ts'
import { endedState, liveState, notConnectedState, stateJson } from './state.ts'

/**
 * **The state, composed from one look** (SCAN-1, D-1193; the plan's §4.2, §5, §8). Red-proofs, against this file alone: the
 * forming bar into the window; `left` as max(0, …).
 */
const composed = (change: Partial<LiveFacts> = {}): LiveState => {
  const state = liveState({ ...exampleLook(), ...change })
  if (state.status !== 'LIVE') throw new Error('a live look composes a LIVE state')
  return state
}

describe('a LIVE state', () => {
  it('prints every moment from the look’s one pair of offsets — his for instants, the broker’s for broker times', () => {
    const state = composed()
    expect([state.written_at, state.written_at_broker]).toEqual(['2026-12-09T13:42:05+03:30', '2026-12-09 12:12:05'])
    expect(state.clock).toEqual({
      broker_offset_minutes: 120, local_offset_minutes: 210, broker_day: '2026-12-09', market_closed_day: false,
      day_starts_at: '2026-12-09T01:30:00+03:30', day_ends_at: '2026-12-10T01:30:00+03:30',
    })
    expect(state.news.events[0]).toMatchObject({ at_broker: '2026-12-09 17:00:00', at: '2026-12-09T18:30:00+03:30' })
    // Another offset of his, not the machine's: every instant moves with it, and nothing else does.
    const utc = composed({ clock: { ...exampleLook().clock, localOffsetMinutes: 0 } })
    expect([utc.written_at, utc.written_at_broker, utc.account.read_at]).toEqual(['2026-12-09T10:12:05+00:00', '2026-12-09 12:12:05', '2026-12-09T10:12:03+00:00'])
  })

  it('prints prices at each symbol’s own digits — two and three — and money with two decimals, never a float', () => {
    const state = composed()
    expect(state.symbol).toEqual({ name: 'XAUUSD', digits: 2, price_scale: 100 })
    expect(state.quote).toEqual({ bid: '3681.42', ask: '3681.52', spread_points: 10, tick_at_broker: '2026-12-09 12:12:04', read_at: '2026-12-09T13:42:04+03:30' })
    expect(state.plans.map((plan) => [plan.entry, plan.stop, plan.lots, plan.risk_pct])).toEqual([['3692.40', '3696.80', '0.25', '1.00'], ['151.234', '150.990', null, '0.50']])
    expect(state.plans[1]?.invalidation).toEqual({ kind: 'M5_CLOSE_BEYOND', level: '150.990' })
    expect(state.positions[0]).toMatchObject({ lots: '0.30', entry: '3682.50', profit: '-32.40', swap: '0.00', opened_broker: '2026-12-09 11:58:21' })
    expect(state.account).toMatchObject({ balance: '10134.20', equity: '10101.80' })
    expect(state.trades_today[0]).toMatchObject({ net: '41.10', r: '0.39', mae_r: '-0.21', state: 'CLOSED', setup_named_after_close: false })
  })

  /** PLAN-PARTS-2 (D-1244): added keys — what a reader of the first ones already holds is not changed by them. */
  it('says a two-target plan’s halves, each with its target, lots and order — a one-target plan’s two keys are null', () => {
    const [first] = exampleLook().plans
    if (first === undefined) throw new Error('the example holds two plans')
    const one = composed().plans[0]
    expect([one?.target2, one?.halves]).toEqual([null, null])
    const two = composed({ plans: [{ ...first, target2Scaled: 367_480, halves: [{ half: 1, targetScaled: 368_360, lotsHundredths: 13, executor: first.executor }, { half: 2, targetScaled: 367_480, lotsHundredths: 12, executor: null }] }] }).plans[0]
    expect(two).toEqual({ ...one, target2: '3674.80', halves: [{ half: 1, target: '3683.60', lots: '0.13', executor: one?.executor }, { half: 2, target: '3674.80', lots: '0.12', executor: null }] })
  })

  it('prints no price for a plan whose symbol the account does not define', () => {
    const [first] = exampleLook().plans
    if (first === undefined) throw new Error('the example holds two plans')
    const state = composed({ plans: [{ ...first, priceScale: null }] })
    expect(state.plans[0]).toMatchObject({ entry: null, stop: null, target: null, structural_cancel: null, executor: { cancel_price: null } })
  })

  it('says what is left of the budget SIGNED — a day over its budget says by how much', () => {
    expect(composed().risk).toMatchObject({ budget: '300.00', used: '123.00', open_risk: '123.00', left: '177.00' })
    const risk = exampleLook().risk
    const over = composed({ risk: { ...risk, budget: risk.budget === null ? null : { ...risk.budget, used: { state: 'known', open_risk_minor: 0, used_minor: 33_000 } } } })
    expect(over.risk.left).toBe('-30.00')
    const unknown = composed({ risk: { ...risk, budget: risk.budget === null ? null : { ...risk.budget, used: { state: 'unknown', reason: 'no-stop' } } } })
    expect([unknown.risk.used, unknown.risk.left]).toEqual([null, null])
  })

  it('says the ceiling of a new plan on its own symbol — its money and percent signed, its reason, and no count it does not know (SIZE-CEIL-1)', () => {
    expect(composed().risk.size_ceiling).toEqual({ state: 'SIZED', money: '50.46', pct: '0.50', limit: 'FRAME', no_plan: null, unknown: null, week_r: '0.39', day_losses: 0 })
    const { risk } = exampleLook()
    const past = { state: 'NO_PLAN', money_minor: -450, bp: -8, limit: 'ACCOUNT_DAY', no_plan: 'BELOW_MIN', unknown: null, week_r_hundredths: -420, dayLosses: 1 } as const
    expect(composed({ risk: { ...risk, sizeCeiling: past } }).risk.size_ceiling).toEqual({ state: 'NO_PLAN', money: '-4.50', pct: '-0.08', limit: 'ACCOUNT_DAY', no_plan: 'BELOW_MIN', unknown: null, week_r: '-4.20', day_losses: 1 })
    const unknown = { state: 'UNKNOWN', money_minor: null, bp: null, limit: null, no_plan: null, unknown: 'CLOSE_WITHOUT_CARD', week_r_hundredths: null, dayLosses: null } as const
    expect(composed({ risk: { ...risk, sizeCeiling: unknown } }).risk.size_ceiling).toEqual({ state: 'UNKNOWN', money: null, pct: null, limit: null, no_plan: null, unknown: 'CLOSE_WITHOUT_CARD', week_r: null, day_losses: null })
    expect(composed({ risk: { ...risk, sizeCeiling: null } }).risk.size_ceiling).toBeNull()
  })

  it('the forming bar is the state’s alone: bars.csv’s rows and range name only the closed bars on disk', () => {
    const state = composed()
    expect(state.forming_bar).toEqual({ time_broker: '2026-12-09 12:12:00', open: '3681.20', high: '3681.61', low: '3681.05', close: '3681.42' })
    expect(state.bars).toMatchObject({ rows: 3, from_broker: '2026-12-08 01:00:00', last_closed_broker: '2026-12-09 12:11:00' })
  })

  it('after a refused rewrite, names what is on disk — the old file — and says it was refused', () => {
    const look = exampleLook()
    const state = composed({ bars: { ...look.bars, onDisk: look.bars.onDisk.slice(0, 2), writeRefused: true } })
    expect(state.bars).toMatchObject({ rows: 2, last_closed_broker: '2026-12-09 12:10:00', write_refused: true })
  })
})

describe('the other statuses', () => {
  it('NOT_CONNECTED keeps the journal’s own parts and nulls what only MetaTrader says now', () => {
    const state = notConnectedState({ ...exampleLook(), reason: 'NO_TERMINAL' })
    expect([state.account, state.risk, state.positions, state.quote, state.forming_bar]).toEqual([null, null, null, null, null])
    expect(state.status_reason).toBe('NO_TERMINAL')
    expect([state.plans?.length, state.trades_today?.length, state.bars?.rows, state.day_calls?.calls.length]).toEqual([2, 1, 3, 1])
  })

  it('ENDED is the header alone — and has no broker time when no clock is left', () => {
    const facts = { writtenAtMs: Date.parse('2026-12-09T13:42:05+03:30'), localOffsetMinutes: 210, brokerOffsetMinutes: 120, login: 53_270_668, symbol: 'XAUUSD', reason: 'OTHER_LOGIN' } as const
    const state = endedState(facts)
    expect(Object.entries(state).filter(([, value]) => value !== null).map(([key]) => key)).toEqual(['format', 'schema', 'mode', 'status', 'status_reason', 'written_at', 'written_at_broker', 'account', 'symbol'])
    expect([state.account, state.symbol, state.written_at_broker]).toEqual([{ login: 53_270_668 }, { name: 'XAUUSD' }, '2026-12-09 12:12:05'])
    expect(endedState({ ...facts, brokerOffsetMinutes: null }).written_at_broker).toBeNull()
  })
})

describe('the file’s text', () => {
  it('keeps the schema’s key order in every status, two-space JSON, LF, a trailing newline, no BOM', () => {
    const states = [composed(), notConnectedState({ ...exampleLook(), reason: 'UNREADABLE' }), endedState({ writtenAtMs: 0, localOffsetMinutes: 210, brokerOffsetMinutes: null, login: 1, symbol: 'XAUUSD', reason: 'SWITCHED_OFF' })]
    for (const state of states) expect(Object.keys(state), state.status).toEqual([...STATE_KEYS])
    const text = stateJson(composed())
    expect(text.startsWith('{\n  "format": "hamrah-market-snapshot",\n  "schema": 3,\n  "mode": "WORK",\n  "status": "LIVE",')).toBe(true)
    expect(text.endsWith('}\n') && !text.includes('\r') && text.charCodeAt(0) !== 0xfeff).toBe(true)
  })
})
