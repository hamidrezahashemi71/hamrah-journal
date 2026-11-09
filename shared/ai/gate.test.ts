import { describe, expect, it } from 'vitest'

import { ALERT_WINDOW_MS, judgeAiGate, type AiGateFacts } from './gate.ts'

/**
 * Red-proofs, each against this file alone: `position !== 'FLAT'` narrowed to `=== 'OPEN'`; `used >= budget` made `>`;
 * the ALERT window's `asked` ignored — each turned a case below red.
 */
const NOW = Date.parse('2026-10-28T05:30:00Z')
const PLAN = '00000000-0000-4000-8000-0000000000d1'

/** Gates on, key fresh, flat, budget untouched, 08:00 local before a 09:30–17:00 window. */
const facts = (changed: Partial<AiGateFacts> = {}): AiGateFacts => ({
  sim: false,
  key: { set: true, last4: 'abcd', expires_on: '2026-11-20', days_left: 23 },
  position: 'FLAT',
  used: 0,
  budget: 50_000,
  timeGates: 1,
  localMinute: 8 * 60,
  allowedFromMinute: 9 * 60 + 30,
  allowedToMinute: 17 * 60,
  dayEnded: false,
  prepMorning: false,
  alert: null,
  nowMs: NOW,
  ...changed,
})

describe('judgeAiGate', () => {
  it('opens in the MORNING, before the allowed hours start', () => {
    expect(judgeAiGate(facts())).toEqual({ open: true, gate: 'MORNING', planCardId: null })
  })

  it('is shut during the session, and with no allowed window it never calls it morning', () => {
    expect(judgeAiGate(facts({ localMinute: 10 * 60 }))).toEqual({ open: false, reason: 'OUTSIDE_GATES' })
    expect(judgeAiGate(facts({ allowedFromMinute: null, allowedToMinute: null }))).toEqual({ open: false, reason: 'NO_WINDOW' })
  })

  it('reads a window across midnight: inside it is the session, after its morning end is morning', () => {
    const night = { allowedFromMinute: 22 * 60, allowedToMinute: 2 * 60 }
    expect(judgeAiGate(facts({ ...night, localMinute: 60 }))).toEqual({ open: false, reason: 'OUTSIDE_GATES' })
    expect(judgeAiGate(facts({ ...night, localMinute: 8 * 60 }))).toMatchObject({ open: true, gate: 'MORNING' })
  })

  it('opens in the EVENING once the day is ended, whatever the hour', () => {
    expect(judgeAiGate(facts({ localMinute: 14 * 60, dayEnded: true }))).toEqual({ open: true, gate: 'EVENING', planCardId: null })
  })

  it('opens for ONE question in the 10 minutes after an R24 fires on a plan, naming the plan', () => {
    const session = { localMinute: 11 * 60 }
    const fired = { firedAtMs: NOW - 60_000, planCardId: PLAN, asked: false }
    expect(judgeAiGate(facts({ ...session, alert: fired }))).toEqual({ open: true, gate: 'ALERT', planCardId: PLAN })
    expect(judgeAiGate(facts({ ...session, alert: { ...fired, asked: true } }))).toEqual({ open: false, reason: 'OUTSIDE_GATES' })
    expect(judgeAiGate(facts({ ...session, alert: { ...fired, firedAtMs: NOW - ALERT_WINDOW_MS } }))).toEqual({ open: false, reason: 'OUTSIDE_GATES' })
    expect(judgeAiGate(facts({ ...session, alert: { ...fired, firedAtMs: NOW - ALERT_WINDOW_MS + 1 } }))).toMatchObject({ open: true, gate: 'ALERT' })
  })

  it('is shut while a position is open — and while none is KNOWN to be flat', () => {
    expect(judgeAiGate(facts({ position: 'OPEN' }))).toEqual({ open: false, reason: 'POSITION' })
    expect(judgeAiGate(facts({ position: 'UNKNOWN' }))).toEqual({ open: false, reason: 'POSITION' })
    expect(judgeAiGate(facts({ position: 'OPEN', dayEnded: true, timeGates: 0 }))).toEqual({ open: false, reason: 'POSITION' })
  })

  it('stops hard at the budget: exactly spent is spent', () => {
    expect(judgeAiGate(facts({ used: 49_999 }))).toMatchObject({ open: true })
    expect(judgeAiGate(facts({ used: 50_000 }))).toEqual({ open: false, reason: 'BUDGET' })
  })

  it('with the gates off, opens any time no position is open', () => {
    expect(judgeAiGate(facts({ timeGates: 0, localMinute: 11 * 60 }))).toEqual({ open: true, gate: 'ANY', planCardId: null })
  })

  it('is off in the simulator, and with no key or an expired one — in that order', () => {
    expect(judgeAiGate(facts({ sim: true, key: { set: false } }))).toEqual({ open: false, reason: 'SIM' })
    expect(judgeAiGate(facts({ key: { set: false }, position: 'OPEN' }))).toEqual({ open: false, reason: 'NO_KEY' })
    expect(judgeAiGate(facts({ key: { set: true, last4: 'abcd', expires_on: '2026-10-27', days_left: -1 } }))).toEqual({ open: false, reason: 'KEY_EXPIRED' })
    expect(judgeAiGate(facts({ key: { set: true, last4: 'abcd', expires_on: '2026-10-28', days_left: 0 } }))).toMatchObject({ open: true })
  })
})

describe('the prep card opens the morning (PREP-1, R3)', () => {
  it('opens MORNING with no allowed hours, and inside them, while the prep card is up before 10:30 broker', () => {
    expect(judgeAiGate(facts({ allowedFromMinute: null, allowedToMinute: null, prepMorning: true }))).toEqual({ open: true, gate: 'MORNING', planCardId: null })
    expect(judgeAiGate(facts({ localMinute: 10 * 60, prepMorning: true }))).toEqual({ open: true, gate: 'MORNING', planCardId: null })
  })

  it('opens nothing the rules before it shut: a position, the budget, the simulator, no key', () => {
    expect(judgeAiGate(facts({ prepMorning: true, position: 'OPEN' }))).toEqual({ open: false, reason: 'POSITION' })
    expect(judgeAiGate(facts({ prepMorning: true, used: 50_000 }))).toEqual({ open: false, reason: 'BUDGET' })
    expect(judgeAiGate(facts({ prepMorning: true, sim: true }))).toEqual({ open: false, reason: 'SIM' })
    expect(judgeAiGate(facts({ prepMorning: true, key: { set: false } }))).toEqual({ open: false, reason: 'NO_KEY' })
  })
})
