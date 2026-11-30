import { describe, expect, it } from 'vitest'

import { liveTouchMs, ownExpiryMs } from './plan-cancel.ts'
import type { ExecutorOrder } from './schemas/executor-order.ts'
import { ENDED_GRACE_MS, lapseOf, type Dealt, type LapseFacts, type LapsePlan } from './plan-lapse.ts'

/**
 * **A plan never placed closes by its structural cancel's touch, or at its own «ساعت انقضا»** (PLAN-CANCEL-1A; his rulings
 * of 2026-11-20 and his plan-mode answer "yes, «منقضی شد» at it"; D-1045) — inside `lapseOf`, after its guards. The
 * scope-warden's risk: the one place a plan could close under him silently. Red-proofs, each against this file alone:
 * the STRUCTURAL branch taken out — "touched, never sent" red; the reopen gate taken out — "reopened after the touch"
 * red; the branch moved before the order guard — "a live order" red; moved into (a) — "an order that ended" red; the
 * own-expiry branch taken out — "its own «ساعت انقضا»" red; its "after it was written" taken out — "before it was
 * written" red; the day bound dropped from it — "the day still binds" red; its set moment read as the plan's writing —
 * "set on an edit to a minute already past" red; the no-clock branch taken out — "with no broker clock" red; the earliest taken out — "a touch after
 * the minutes ran out" red; `liveTouchMs`'s level, side or since check dropped — "a level he has since replaced" red.
 */
const WRITTEN = '2026-11-20T08:00:00.000Z' // 11:30 Tehran, 10:00 broker (UTC+2)
const at = (iso: string): number => Date.parse(iso)
const DAY_END = at('2026-11-20T22:00:00.000Z')
const TOUCH = at('2026-11-20T08:42:00.000Z')

const PLAN: LapsePlan = { created_at: WRITTEN, updated_at: WRITTEN, triggered_at: null, trigger_required: null }
const FACTS: LapseFacts = { lapseMinutes: 60, exitByMs: null, ownExpiry: null, structuralMs: null, dayEndMs: DAY_END, reopenedMs: null, held: null, releasedMs: null, holdEndMs: DAY_END }
const NONE: Dealt = { tickets: new Set(), dealsAtMs: at('2026-11-21T00:00:00.000Z') }

function order(status: ExecutorOrder['status'], updated: string) {
  return {
    id: 'ord00001', status, refusal: status === 'REFUSED' ? ('TOO_CLOSE' as const) : null, retcode: null, cancel_id: null, expires_broker: '2026-11-20T12:00:00',
    created_at: '2026-11-20T08:10:00.000Z', order_ticket: status === 'REFUSED' ? null : 'ORDER:356967001', updated_at: updated,
    doubt: null, settled_by: null,
  }
}

describe('STRUCTURAL «لغو ساختاری» — a plan never placed, at the touch', () => {
  it('touched, never sent: closed at the touch’s minute, by its own cause — before the minutes run out', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, structuralMs: TOUCH })).toEqual({ at: TOUCH, source: 'STRUCTURAL', rule: 'structural' })
  })

  it('touched, sent and refused every time — still never placed: closed at the touch', () => {
    expect(lapseOf(PLAN, [order('REFUSED', '2026-11-20T08:20:00.000Z')], NONE, { ...FACTS, structuralMs: TOUCH }))
      .toEqual({ at: TOUCH, source: 'STRUCTURAL', rule: 'structural' })
  })

  it('a live order is the EA’s: no close under it, whatever was touched (D-388)', () => {
    expect(lapseOf(PLAN, [order('PLACED', '2026-11-20T08:20:00.000Z')], NONE, { ...FACTS, structuralMs: TOUCH })).toBeNull()
  })

  it('an order that ended stays item 14’s (a): its grace, its cause — never STRUCTURAL (scope-warden: "a plan never sent")', () => {
    expect(lapseOf(PLAN, [order('REMOVED', '2026-11-20T08:40:00.000Z')], NONE, { ...FACTS, structuralMs: TOUCH }))
      .toEqual({ at: at('2026-11-20T08:40:00.000Z') + ENDED_GRACE_MS, source: 'LAPSED', rule: 'ended' })
  })

  it('reopened after the touch: the cancel is spent — the reopen’s clock (D-860’s "kept once")', () => {
    const reopened = at('2026-11-20T09:00:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, structuralMs: TOUCH, reopenedMs: reopened })).toEqual({ at: reopened + 60 * 60_000, source: 'LAPSED', rule: 'reopened' })
  })

  it('reopened before the touch: the touch closes it', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, structuralMs: TOUCH, reopenedMs: at('2026-11-20T08:30:00.000Z') }))
      .toEqual({ at: TOUCH, source: 'STRUCTURAL', rule: 'structural' })
  })

  it('the holds stand: never under him; held by hand, to its day’s end «بسته شد», as every rule', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, structuralMs: TOUCH, held: 'edit' })).toBeNull()
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, structuralMs: TOUCH, held: 'hand' })).toEqual({ at: DAY_END, source: 'LAPSED', rule: 'held-by-hand' })
  })

  it('a hand hold released after the touch: closed at the release, never backdated', () => {
    const released = at('2026-11-20T09:10:00.000Z')
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, structuralMs: TOUCH, releasedMs: released })).toEqual({ at: released, source: 'STRUCTURAL', rule: 'structural' })
  })
})

describe('EXPIRED «منقضی شد» at its own «ساعت انقضا» (his answer)', () => {
  const OWN = at('2026-11-20T11:00:00.000Z') // 13:00 broker
  const own = (atMs: number, setMs = at(WRITTEN)) => ({ atMs, setMs })

  it('its own «ساعت انقضا»: closed «منقضی شد» at it — in place of the minutes and of «خروج تا»', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: own(OWN), exitByMs: at('2026-11-20T10:00:00.000Z') }))
      .toEqual({ at: OWN, source: 'EXPIRED', rule: 'own-expiry' })
  })

  it('an expiry before it was written is no rule of it — the minutes are', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: own(at('2026-11-20T07:00:00.000Z')) }))
      .toEqual({ at: at(WRITTEN) + 60 * 60_000, source: 'LAPSED', rule: 'written' })
  })

  it('set on an edit to a minute already past: no rule of it — the general one, as on a create (the reviewer’s minor 2)', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: own(OWN, at('2026-11-20T11:30:00.000Z')) })).toEqual({ at: at(WRITTEN) + 60 * 60_000, source: 'LAPSED', rule: 'written' })
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: own(OWN, at('2026-11-20T10:30:00.000Z')) })).toEqual({ at: OWN, source: 'EXPIRED', rule: 'own-expiry' })
  })

  it('with no broker clock, nothing earlier than its day’s end closes it — the minutes would close it before his time', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: 'no-clock' })).toEqual({ at: DAY_END, source: 'LAPSED', rule: 'day-end' })
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: 'no-clock', dayEndMs: null })).toBeNull()
  })

  it('the day still binds it', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: own(at('2026-11-20T23:00:00.000Z')) })).toEqual({ at: DAY_END, source: 'EXPIRED', rule: 'day-end' })
  })

  it('a touch of its structural cancel before it comes first — and one after it never reopens what had expired (the earliest)', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: own(OWN), structuralMs: TOUCH })).toEqual({ at: TOUCH, source: 'STRUCTURAL', rule: 'structural' })
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, ownExpiry: own(OWN), structuralMs: at('2026-11-20T11:20:00.000Z') }))
      .toEqual({ at: OWN, source: 'EXPIRED', rule: 'own-expiry' })
  })

  it('a touch after the minutes ran out: a journal catching up closes it by the minutes, as it would have (the reviewer’s 6)', () => {
    expect(lapseOf(PLAN, [], NONE, { ...FACTS, structuralMs: at('2026-11-20T09:30:00.000Z') })).toEqual({ at: at(WRITTEN) + 60 * 60_000, source: 'LAPSED', rule: 'written' })
  })

  it('a plan whose order ended keeps (a)’s grace: the order had its own time', () => {
    expect(lapseOf(PLAN, [order('EXPIRED', '2026-11-20T10:00:00.000Z')], NONE, { ...FACTS, ownExpiry: own(OWN) }))
      .toEqual({ at: at('2026-11-20T10:00:00.000Z') + ENDED_GRACE_MS, source: 'EXPIRED', rule: 'ended' })
  })
})

describe('the touch that voids it is of the level it holds now (data-integrity-reviewer’s M2)', () => {
  const PLANNED = { structural_cancel_price_scaled: 356_000, entry_price_scaled: 358_250 }
  const touch = { level_scaled: 356_000, cancel_when: 'LE' as const, firedMs: TOUCH }
  const since = at(WRITTEN)

  it('its own level, its side, after it was set: the touch', () => {
    expect(liveTouchMs(touch, PLANNED, since)).toBe(TOUCH)
  })

  it('a level he has since replaced, an entry moved across it, a touch before the level was set, or none: nothing', () => {
    expect(liveTouchMs(touch, { ...PLANNED, structural_cancel_price_scaled: 355_000 }, since)).toBeNull()
    expect(liveTouchMs(touch, { ...PLANNED, entry_price_scaled: 355_500 }, since)).toBeNull()
    expect(liveTouchMs(touch, PLANNED, TOUCH + 60_000)).toBeNull()
    expect(liveTouchMs(null, PLANNED, since)).toBeNull()
    expect(liveTouchMs(touch, { ...PLANNED, structural_cancel_price_scaled: null }, since)).toBeNull()
  })
})

describe('«ساعت انقضا» as an instant: the broker’s clock, on the broker day it was written', () => {
  it('13:00 broker at UTC+2 is 11:00 UTC that day; no clock, no instant', () => {
    expect(ownExpiryMs(at(WRITTEN), 13 * 60, 120)).toBe(at('2026-11-20T11:00:00.000Z'))
    expect(ownExpiryMs(at(WRITTEN), 13 * 60, null)).toBeNull()
    expect(ownExpiryMs(at(WRITTEN), null, 120)).toBeNull()
  })

  it('written after the broker’s midnight but before his: the broker’s day, not his', () => {
    // 2026-11-20 22:30 UTC = 00:30 broker on the 21st (and 02:00 Tehran on the 21st): 13:00 broker on the 21st.
    expect(ownExpiryMs(at('2026-11-20T22:30:00.000Z'), 13 * 60, 120)).toBe(at('2026-11-21T11:00:00.000Z'))
  })
})
