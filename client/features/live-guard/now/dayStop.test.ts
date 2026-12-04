import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../../shared/schemas/alert-event.ts'
import type { DayRulesToday } from '../../../../shared/schemas/day-mood.ts'
import { dayStopOf, limitReachedToday } from './dayStop.ts'

/**
 * **The day's stop and R1's fact, as the box says them — display only** (GUARD-BOX-1 §1.6, §4.1; D-1140;
 * data-integrity-reviewer A1/A2): only the server's own facts stop the day; R1 is a fact of THIS broker day's 100 % row.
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

describe('whether the day is stopped', () => {
  it('stops at his most of trades — the server\'s own count, n = max', () => {
    expect(dayStopOf({ rules: rules(), status: watching({ trades: { n: 2, max: 2 } }), accountId: MINE })).toBe('R6')
    expect(dayStopOf({ rules: rules(), status: watching({ trades: { n: 1, max: 2 } }), accountId: MINE })).toBeNull()
  })

  it('stops on the mood gate — silenced too: silence hides the voice, never the gate (D-981)', () => {
    const gate = { mood: 'ANGRY', at: '2026-12-04T09:00:00.000Z', silenced: false } as const
    expect(dayStopOf({ rules: rules({ gate }), status: watching(), accountId: MINE })).toBe('R29')
    expect(dayStopOf({ rules: rules({ gate: { ...gate, silenced: true } }), status: watching(), accountId: MINE })).toBe('R29')
  })

  it('stops on his «پایان روز» — first, over the gate and the count', () => {
    const day_end = { ended_by: 'MANUAL', at: '2026-12-04T10:00:00.000Z', note: null } as const
    const gate = { mood: 'ANGRY', at: '2026-12-04T09:00:00.000Z', silenced: false } as const
    expect(dayStopOf({ rules: rules({ day_end, gate }), status: watching({ trades: { n: 3, max: 2 } }), accountId: MINE })).toBe('DAY_END')
  })

  it('is not stopped with none of them, nor by another account\'s count, nor with nothing read', () => {
    expect(dayStopOf({ rules: rules(), status: watching(), accountId: MINE })).toBeNull()
    expect(dayStopOf({ rules: rules(), status: watching({ account_id: 'acct-other', trades: { n: 2, max: 2 } }), accountId: MINE })).toBeNull()
    expect(dayStopOf({ rules: null, status: null, accountId: MINE })).toBeNull()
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
