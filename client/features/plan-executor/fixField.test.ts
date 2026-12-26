import { describe, expect, it } from 'vitest'

import type { GateId, GateReason } from '../../../shared/executor/send-gates.ts'
import { fixFieldOf } from './fixField.ts'

/** «اصلاح» opens on the box a ✖ row is about — and is not offered where no box of the plan can fix it (D-768). */
const shut = (gate: GateId, reason: GateReason) => fixFieldOf({ gate, pass: false, reason })

describe('the box «اصلاح» opens on', () => {
  it('an incomplete plan: its first empty box', () => {
    expect(shut('S1', { key: 'incomplete', missing: ['target', 'lots'] })).toBe('target')
    expect(shut('S1', { key: 'incomplete', missing: ['symbol'] })).toBe('symbol')
    expect(shut('S1', { key: 'incomplete', missing: ['side', 'entry'] })).toBe('direction')
    expect(shut('S1', { key: 'incomplete', missing: ['lots'] })).toBe('volume')
  })

  it('a price on the wrong side, and an R:R under the minimum', () => {
    expect(shut('S1', { key: 'stop-side' })).toBe('stop')
    expect(shut('S1', { key: 'target-side' })).toBe('target')
    expect(shut('S2', { key: 'rr-below', rr_hundredths: 150, min_hundredths: 200, source: 'account' })).toBe('target')
  })

  it('a two-target plan (D-1237): its targets, or the volume its halves are cut from', () => {
    expect(shut('S1', { key: 'target2-side' })).toBe('target')
    expect(shut('S2', { key: 'rr-parts-below', first_hundredths: 100, second_hundredths: 300, average_hundredths: 200, min_hundredths: 150, source: 'account' })).toBe('target')
    expect(shut('S1', { key: 'half-empty', half: 1 })).toBe('volume')
    expect(shut('S1', { key: 'half-below-min', half: 2, lots_hundredths: 1, min_lot: 2 })).toBe('volume')
    expect(shut('S1', { key: 'half-off-step', half: 1, lots_hundredths: 5, lot_step: 2 })).toBe('volume')
  })

  it('the risk cap, the budget and the prop room: the risk %', () => {
    expect(shut('S3', { key: 'risk-above', risk_minor: 10_400, cap_minor: 10_000 })).toBe('risk')
    expect(shut('S3', { key: 'risk-above-symbol', symbol: 'US500', distance_minor: 6_000, cap_minor: 5_000 })).toBe('risk') // RISK-FRAME-1
    expect(shut('S4', { key: 'budget-low', room_minor: 5_000, risk_minor: 5_200 })).toBe('risk')
    expect(shut('S5', { key: 'prop-low', which: 'daily', room_minor: 5_000, risk_minor: 5_200 })).toBe('risk')
    // RISK-FRAME-1 session 2 (D-1209): the symbol's day room and the open risk with the orders waiting — sized down as well
    expect(shut('S4', { key: 'symbol-low', symbol: 'XAUUSD', room_minor: 6_781, risk_minor: 10_334 })).toBe('risk')
    expect(shut('S5', { key: 'pending-low', n: 1, sum_minor: 10_947, risk_minor: 10_965, limit_minor: 19_496 })).toBe('risk')
  })

  it('nothing for what the plan’s boxes cannot change: the press’s moment, the day, unread facts — or a ✓', () => {
    expect(shut('S1', { key: 'not-today', plan_day: '2026-10-11' })).toBeNull()
    expect(shut('S1', { key: 'not-open' })).toBeNull()
    expect(shut('S3', { key: 'no-facts' })).toBeNull()
    expect(shut('S3', { key: 'exit-cost-unknown' })).toBeNull()
    expect(shut('S4', { key: 'daily-limit-reached' })).toBeNull()
    expect(shut('S6', { key: 'near-rollover' })).toBeNull()
    expect(shut('S6', { key: 'mood-gate', mood: 'GREEDY' })).toBeNull()
    expect(shut('S7', { key: 'plan-live', expires_broker: '2026-10-22T12:52:00' })).toBeNull()
    expect(shut('S7', { key: 'plan-filled' })).toBeNull()
    expect(shut('S8', { key: 'heartbeat-stale' })).toBeNull()
    expect(shut('S9', { key: 'switch-off' })).toBeNull()
    expect(shut('S5', { key: 'pending-unread' })).toBeNull()
    expect(shut('S5', { key: 'positions-moved' })).toBeNull()
    expect(shut('S5', { key: 'pending-no-stop', ticket: 'ORDER:375371967' })).toBeNull()
    expect(fixFieldOf({ gate: 'S3', pass: true, reason: { key: 'risk-ok', risk_minor: 5_200, cap_minor: 10_000 } })).toBeNull()
  })
})
