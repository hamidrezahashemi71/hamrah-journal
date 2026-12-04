import { describe, expect, it } from 'vitest'

import type { DayGate, GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../../shared/schemas/alert-event.ts'
import type { DayRulesToday } from '../../../../shared/schemas/day-mood.ts'
import { dayStopOf, limitReachedToday, stopsTheDay } from './dayStop.ts'

/**
 * **The day's stop and R1's fact, as the box says them — display only** (GUARD-BOX-1 §1.6, §4.1; D-1140;
 * data-integrity-reviewer A1/A2): the stop is E-6's own reading, lent to the guard's status (GUARD-READ-1, D-1147/D-1148),
 * and his «پایان روز» where there is none; R1 is a fact of THIS broker day's 100 % row. Red-proofs, this file alone: the
 * mood gate still read from the day rules; the count of trades still read from the status; another account's day gate
 * taken; his «پایان روز» over E-6's own R1; R9 read as a stopped day.
 */
const MINE = 'acct-mine'
const watching = (over: Partial<Extract<GuardStatus, { state: 'watching' }>> = {}): GuardStatus => ({
  state: 'watching', account_id: MINE, login: 53_270_668, at: '2026-12-04T12:30:00+03:30', broker_day: '2026-12-04', unavailable: [], unpriced: [],
  scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, trades: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000,
  reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false }, ...over,
})
const rules = (over: Partial<DayRulesToday> = {}): DayRulesToday => ({
  day: '2026-12-04', gate: null, balance_shown: true, day_end: null, missed_urge: null, first_touch_warning: '', pause: null, live_orders: 0, trading_day: null, ...over,
})
const r1 = (step: number, broker_day: string, account_id = MINE): AlertEvent => ({
  id: `r1-${String(step)}-${broker_day}`, account_id, rule: 'R1', level: 3, subject: '', step, broker_day, broker_time: `${broker_day}T23:10:00`,
  day: '2026-12-04', occurred_at: '2026-12-04T00:40:00+03:30', measured: {},
})
const DAY_END = { ended_by: 'MANUAL', at: '2026-12-04T10:00:00.000Z', note: null } as const
const GATE = { mood: 'ANGRY', at: '2026-12-04T09:00:00.000Z', silenced: false } as const

describe('whether the day is stopped', () => {
  it('is E-6\'s own reading while the guard watches this account — each of its five, as lent', () => {
    const gates: DayGate[] = [{ rule: 'R1' }, { rule: 'R6', n: 2, max: 2 }, { rule: 'R29', mood: 'GREEDY' }, { rule: 'R9' }, { rule: 'DAY_END' }]
    for (const gate of gates) expect(dayStopOf({ rules: rules(), status: watching({ day_gate: gate }), accountId: MINE })).toEqual(gate)
  })

  it('E-6\'s order stands over his «پایان روز»: its R1 first', () => {
    expect(dayStopOf({ rules: rules({ day_end: DAY_END }), status: watching({ day_gate: { rule: 'R1' } }), accountId: MINE })).toEqual({ rule: 'R1' })
  })

  it('his «پایان روز» while E-6 says none — the seconds between his press and the guard\'s next tick', () => {
    expect(dayStopOf({ rules: rules({ day_end: DAY_END }), status: watching({ day_gate: null }), accountId: MINE })).toEqual({ rule: 'DAY_END' })
    expect(dayStopOf({ rules: rules(), status: watching({ day_gate: null }), accountId: MINE })).toBeNull()
  })

  it('reads the mood gate and the count of trades no more: only E-6 stops the day by them (the interim reading gone)', () => {
    expect(dayStopOf({ rules: rules({ gate: GATE }), status: watching({ day_gate: null }), accountId: MINE })).toBeNull()
    expect(dayStopOf({ rules: rules(), status: watching({ day_gate: null, trades: { n: 2, max: 2 } }), accountId: MINE })).toBeNull()
  })

  it('not watching this account, or no gate lent: his «پایان روز» alone — never another account\'s gate', () => {
    expect(dayStopOf({ rules: rules({ gate: GATE }), status: watching({ account_id: 'acct-other', day_gate: { rule: 'R1' } }), accountId: MINE })).toBeNull()
    expect(dayStopOf({ rules: rules({ day_end: DAY_END }), status: watching({ account_id: 'acct-other', day_gate: { rule: 'R1' } }), accountId: MINE })).toEqual({ rule: 'DAY_END' })
    expect(dayStopOf({ rules: rules({ day_end: DAY_END }), status: { state: 'absent', reason: 'terminal' }, accountId: MINE })).toEqual({ rule: 'DAY_END' })
    expect(dayStopOf({ rules: rules({ day_end: DAY_END, gate: GATE }), status: watching(), accountId: MINE })).toEqual({ rule: 'DAY_END' })
    expect(dayStopOf({ rules: rules({ gate: GATE }), status: watching(), accountId: MINE })).toBeNull()
    expect(dayStopOf({ rules: null, status: null, accountId: MINE })).toBeNull()
  })

  it('R9 removes orders — it is no stopped day; every other stop is', () => {
    expect(stopsTheDay({ rule: 'R9' })).toBe(false)
    expect(stopsTheDay(null)).toBe(false)
    for (const gate of [{ rule: 'R1' }, { rule: 'R6', n: 1, max: 1 }, { rule: 'R29', mood: 'ANGRY' }, { rule: 'DAY_END' }] as const) expect(stopsTheDay(gate)).toBe(true)
  })
})

describe('R1\'s fact: the daily loss limit reached today', () => {
  it('is never read from R1\'s 50 % or 75 % rows', () => {
    expect(limitReachedToday({ alerts: [r1(50, '2026-12-04'), r1(75, '2026-12-04')], status: watching(), accountId: MINE })).toBe(false)
  })

  it('is said for a 100 % row of this broker day', () => {
    expect(limitReachedToday({ alerts: [r1(50, '2026-12-04'), r1(100, '2026-12-04')], status: watching(), accountId: MINE })).toBe(true)
  })

  it('is not said for yesterday\'s 100 % row filed on today\'s local tab (the New York close after midnight)', () => {
    expect(limitReachedToday({ alerts: [r1(100, '2026-12-03')], status: watching(), accountId: MINE })).toBe(false)
  })

  it('is not said for another account\'s row, nor while the guard watches another account, nor with no status', () => {
    expect(limitReachedToday({ alerts: [r1(100, '2026-12-04', 'acct-other')], status: watching(), accountId: MINE })).toBe(false)
    expect(limitReachedToday({ alerts: [r1(100, '2026-12-04')], status: watching({ account_id: 'acct-other' }), accountId: MINE })).toBe(false)
    expect(limitReachedToday({ alerts: [r1(100, '2026-12-04')], status: null, accountId: MINE })).toBe(false)
  })
})
